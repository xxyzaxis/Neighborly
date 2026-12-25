import { BaseFilesystem, ERRNO_CODES } from "@electric-sql/pglite/basefs";

export const BlockSize = 65536;
const Volatile = /^\/(postmaster\.(pid|opts)$|base\/pgsql_tmp|pg_stat_tmp\/)/;

function Fail(Name) {
	const Problem = new Error(Name);
	Problem.code = ERRNO_CODES[Name];
	return Problem;
}

export class BlockFiles extends BaseFilesystem {
	constructor(Store, Image, CacheBlocks = 48) {
		super("copy");
		this.Store = Store;
		this.Image = Image;
		this.CacheBlocks = CacheBlocks;
		this.Nodes = new Map();
		this.Children = new Map([["", new Set()]]);
		this.Cache = new Map();
		this.Dirty = new Set();
		this.Dropped = new Set();
		this.Stored = new Set(Store.ReadKeys());
		this.Open = new Map();
		this.NextHandle = 1;
		this.IsMetaDirty = false;
		this.Counters = { Loads: 0, Inflated: 0, Flushes: 0, Blocks: 0, Metas: 0 };
		const Saved = Store.ReadMeta();
		this.NextId = Saved?.NextId ?? Image.Files.length + 1;
		this.Changed = new Map(Saved?.Changed ?? []);
		this.Nodes.set("", { Id: 0, IsDirectory: true, Mode: 0o40700, Size: 0, First: 0, Count: 0 });
		Image.Files.forEach(([Path, Mode, Size, First], Position) => {
			if (!this.Changed.has(Path)) this.Attach(Path, { Id: Position + 1, IsDirectory: First < 0, Mode, Size, First, Count: First < 0 ? 0 : Math.ceil(Size / BlockSize) });
		});
		for (const [Path, Row] of this.Changed) if (Row) this.Attach(Path, { Id: Row[0], IsDirectory: Row[1] === 1, Mode: Row[2], Size: Row[3], First: Row[4], Count: Row[5] });
	}

	Attach(Path, Node) {
		this.Nodes.set(Path, Node);
		if (Node.IsDirectory && !this.Children.has(Path)) this.Children.set(Path, new Set());
		const Cut = Path.lastIndexOf("/");
		const Parent = Path.slice(0, Cut);
		if (!this.Children.has(Parent)) this.Children.set(Parent, new Set());
		this.Children.get(Parent).add(Path.slice(Cut + 1));
	}

	Detach(Path) {
		this.Nodes.delete(Path);
		const Cut = Path.lastIndexOf("/");
		this.Children.get(Path.slice(0, Cut))?.delete(Path.slice(Cut + 1));
		this.Children.delete(Path);
	}

	Mark(Path, Node) {
		if (Volatile.test(Path)) return;
		this.Changed.set(Path, Node ? [Node.Id, Node.IsDirectory ? 1 : 0, Node.Mode, Node.Size, Node.First, Node.Count] : null);
		this.IsMetaDirty = true;
	}

	Find(Path) {
		const Node = this.Nodes.get(Path);
		if (!Node) throw Fail("ENOENT");
		return Node;
	}

	Load(Node, Number) {
		const Key = Node.Id * 1048576 + Number;
		const Known = this.Cache.get(Key);
		if (Known) {
			this.Cache.delete(Key);
			this.Cache.set(Key, Known);
			return Known;
		}
		let Block = null;
		if (this.Stored.has(Key)) {
			this.Counters.Loads++;
			Block = new Uint8Array(BlockSize);
			Block.set(this.Store.ReadBlock(Key));
		} else if (Number < Node.Count) {
			const Found = this.Image.ReadChunk(Node.First + Number);
			this.Counters.Inflated++;
			if (Found) {
				Block = new Uint8Array(BlockSize);
				Block.set(Found);
			}
		}
		Block ??= new Uint8Array(BlockSize);
		this.Cache.set(Key, Block);
		if (this.Cache.size > this.CacheBlocks + this.Dirty.size) this.Trim();
		return Block;
	}

	Trim() {
		for (const Key of this.Cache.keys()) {
			if (this.Cache.size <= this.CacheBlocks + this.Dirty.size) return;
			if (!this.Dirty.has(Key)) this.Cache.delete(Key);
		}
	}

	Forget(Node, From) {
		const Start = Node.Id * 1048576 + From;
		const End = (Node.Id + 1) * 1048576;
		for (const Key of [...this.Cache.keys()]) if (Key >= Start && Key < End) this.Cache.delete(Key);
		for (const Key of [...this.Dirty]) if (Key >= Start && Key < End) this.Dirty.delete(Key);
		for (const Key of [...this.Stored]) {
			if (Key < Start || Key >= End) continue;
			this.Stored.delete(Key);
			this.Dropped.add(Key);
		}
		Node.Count = Math.min(Node.Count, From);
	}

	Flush() {
		if (this.Dirty.size === 0 && this.Dropped.size === 0 && !this.IsMetaDirty) return;
		this.Counters.Flushes++;
		for (const Key of this.Dropped) this.Store.DeleteBlock(Key);
		this.Dropped.clear();
		for (const Key of this.Dirty) {
			this.Store.WriteBlock(Key, this.Cache.get(Key));
			this.Stored.add(Key);
			this.Counters.Blocks++;
		}
		this.Dirty.clear();
		if (this.IsMetaDirty) {
			this.Store.WriteMeta({ NextId: this.NextId, Changed: [...this.Changed] });
			this.IsMetaDirty = false;
			this.Counters.Metas++;
		}
		this.Trim();
	}

	chmod(Path, Mode) {
		const Node = this.Find(Path);
		const Next = (Node.IsDirectory ? 0o40000 : 0o100000) | (Mode & 0o7777);
		if (Next === Node.Mode) return;
		Node.Mode = Next;
		this.Mark(Path, Node);
	}

	Describe(Node) {
		return { dev: 0, ino: Node.Id, mode: Node.Mode, nlink: 1, uid: 0, gid: 0, rdev: 0, size: Node.Size, blksize: 8192, blocks: Math.ceil(Node.Size / 512), atime: 0, mtime: 0, ctime: 0 };
	}

	lstat(Path) {
		return this.Describe(this.Find(Path));
	}

	fstat(Handle) {
		return this.Describe(this.Open.get(Handle).Node);
	}

	mkdir(Path, Options) {
		if (this.Nodes.has(Path)) throw Fail("EEXIST");
		const Node = { Id: this.NextId++, IsDirectory: true, Mode: 0o40000 | ((Options?.mode ?? 0o700) & 0o7777), Size: 0, First: -1, Count: 0 };
		this.Attach(Path, Node);
		this.Mark(Path, Node);
	}

	open(Path) {
		const Handle = this.NextHandle++;
		this.Open.set(Handle, { Node: this.Find(Path), Path });
		return Handle;
	}

	close(Handle) {
		this.Open.delete(Handle);
	}

	readdir(Path) {
		if (!this.Find(Path).IsDirectory) throw Fail("ENOTDIR");
		return [".", "..", ...this.Children.get(Path)];
	}

	read(Handle, Buffer, Offset, Length, Position) {
		const { Node } = this.Open.get(Handle);
		const Total = Math.min(Length, Math.max(0, Node.Size - Position));
		for (let Done = 0; Done < Total; ) {
			const At = Position + Done;
			const Inside = At % BlockSize;
			const Part = Math.min(BlockSize - Inside, Total - Done);
			Buffer.set(this.Load(Node, Math.floor(At / BlockSize)).subarray(Inside, Inside + Part), Offset + Done);
			Done += Part;
		}
		return Total;
	}

	write(Handle, Buffer, Offset, Length, Position) {
		const { Node, Path } = this.Open.get(Handle);
		const Source = Buffer instanceof Uint8Array ? Buffer : new Uint8Array(Buffer, 0);
		for (let Done = 0; Done < Length; ) {
			const At = Position + Done;
			const Inside = At % BlockSize;
			const Part = Math.min(BlockSize - Inside, Length - Done);
			const Number = Math.floor(At / BlockSize);
			this.Load(Node, Number).set(Source.subarray(Offset + Done, Offset + Done + Part), Inside);
			this.Dirty.add(Node.Id * 1048576 + Number);
			Done += Part;
		}
		if (Position + Length > Node.Size) {
			Node.Size = Position + Length;
			this.Mark(Path, Node);
		}
		return Length;
	}

	rename(From, To) {
		const Node = this.Find(From);
		if (Node.IsDirectory) {
			for (const Name of [...this.Children.get(From)]) {
				if (!this.Nodes.has(To)) this.mkdir(To, { mode: Node.Mode });
				this.rename(`${From}/${Name}`, `${To}/${Name}`);
			}
			if (!this.Nodes.has(To)) this.mkdir(To, { mode: Node.Mode });
			this.rmdir(From);
			return;
		}
		if (this.Nodes.has(To)) this.unlink(To);
		this.Detach(From);
		this.Mark(From, null);
		this.Attach(To, Node);
		this.Mark(To, Node);
		for (const Item of this.Open.values()) if (Item.Node === Node) Item.Path = To;
	}

	rmdir(Path) {
		if (this.Children.get(Path)?.size > 0) throw Fail("ENOTEMPTY");
		this.Find(Path);
		this.Detach(Path);
		this.Mark(Path, null);
	}

	truncate(Path, Length = 0) {
		const Node = this.Find(Path);
		if (Length === Node.Size) return;
		if (Length < Node.Size) {
			const Inside = Length % BlockSize;
			if (Inside > 0) {
				const Number = Math.floor(Length / BlockSize);
				this.Load(Node, Number).fill(0, Inside);
				this.Dirty.add(Node.Id * 1048576 + Number);
			}
			this.Forget(Node, Math.ceil(Length / BlockSize));
		}
		Node.Size = Length;
		this.Mark(Path, Node);
	}

	unlink(Path) {
		const Node = this.Find(Path);
		this.Forget(Node, 0);
		this.Detach(Path);
		this.Mark(Path, null);
	}

	utimes() {}

	writeFile(Path, Data, Options) {
		const Body = typeof Data === "string" ? new TextEncoder().encode(Data) : Data;
		if (!this.Nodes.has(Path)) {
			const Node = { Id: this.NextId++, IsDirectory: false, Mode: 0o100000 | ((Options?.mode ?? 0o600) & 0o7777), Size: 0, First: 0, Count: 0 };
			this.Attach(Path, Node);
			this.Mark(Path, Node);
		}
		if (Body.length === 0) return;
		const Handle = this.open(Path);
		this.write(Handle, Body, 0, Body.length, 0);
		this.close(Handle);
	}
}
