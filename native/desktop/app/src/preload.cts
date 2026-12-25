import { contextBridge, ipcRenderer } from "electron";

type Note = { Title: string; Body: string; Path?: string };

if (location.protocol.startsWith("http")) {
	contextBridge.exposeInMainWorld("NeighborlyDesktop", {
		Platform: process.platform,
		SetUnread: (Count: number) => ipcRenderer.send("unread", Number(Count)),
		Notify: (Note: Note) => ipcRenderer.send("notify", { Title: String(Note.Title), Body: String(Note.Body), Path: String(Note.Path ?? "/notifications") }),
	});
}
