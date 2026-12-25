package app.neighborly.launcher

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import app.neighborly.update.FailureReason
import app.neighborly.update.UpdateFailure
import app.neighborly.update.UpdatePlan
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class UpdateCheckService : JobService() {
	override fun onStartJob(parameters: JobParameters): Boolean {
		thread(name = "update-check") {
			val needsRetry = try {
				val plan = (application as LauncherApplication).engine.plan()
				if (plan is UpdatePlan.Install && plan.isUpdate) {
					UpdateNotifier.show(this, plan.release.versionName)
				} else {
					UpdateNotifier.clear(this)
				}
				false
			} catch (failure: UpdateFailure) {
				failure.reason == FailureReason.Offline || failure.reason == FailureReason.Server
			}
			jobFinished(parameters, needsRetry)
		}
		return true
	}

	override fun onStopJob(parameters: JobParameters) = true

	companion object {
		private const val IDENTIFIER = 1

		fun schedule(context: Context) {
			val scheduler = context.getSystemService(JobScheduler::class.java)
			if (scheduler.getPendingJob(IDENTIFIER) != null) return
			scheduler.schedule(
				JobInfo.Builder(IDENTIFIER, ComponentName(context, UpdateCheckService::class.java))
					.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
					.setPeriodic(TimeUnit.HOURS.toMillis(12), TimeUnit.HOURS.toMillis(4))
					.setPersisted(true)
					.build(),
			)
		}
	}
}
