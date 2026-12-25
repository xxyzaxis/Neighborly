package app.neighborly.update

enum class FailureReason {
	Offline,
	Server,
	Untrusted,
	Expired,
	Unsupported,
	Corrupted,
	Storage,
	WrongSigner,
	Conflict,
	InstallBlocked,
	NotConfigured,
}

class UpdateFailure(val reason: FailureReason, cause: Throwable? = null) : Exception(reason.name, cause)
