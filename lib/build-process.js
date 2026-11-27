import { spawn, execFileSync } from "node:child_process";

/** Bound a measurement process and its Chrome children; retain completed files. */
export function runNode(args, { cwd, timeoutMs = 0 } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, args, { cwd, stdio: "inherit", detached: process.platform !== "win32" });
		let timedOut = false;
		const timer = timeoutMs ? setTimeout(() => {
			timedOut = true;
			console.log("Measurement time budget reached; building the results saved so far.");
			try {
				if (process.platform === "win32") {
					try {
						execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
					} catch {
						// Some local Windows sandboxes allow killing only our direct child.
						child.kill("SIGKILL");
					}
				} else {
					process.kill(-child.pid, "SIGTERM");
				}
			} catch (error) {
				if (error.code !== "ESRCH" && child.exitCode === null) reject(error);
			}
		}, timeoutMs) : null;
		child.on("error", error => { clearTimeout(timer); reject(error); });
		child.on("close", code => {
			clearTimeout(timer);
			if (timedOut || code === 0) resolve({ timedOut });
			else reject(new Error(`${args.join(" ")} exited with code ${code}`));
		});
	});
}
