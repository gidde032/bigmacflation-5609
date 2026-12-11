// Minimal CDP driver for a locally installed Chrome/Chromium; no npm browser dependency.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function launchBrowser(port = 9447, { args = [] } = {}) {
	const executable = process.env.BROWSER_EXECUTABLE ?? (process.platform === 'darwin'
		? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
		: process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
	const profile = mkdtempSync(join(tmpdir(), 'bigmac-browser-'));
	const proc = spawn(executable, ['--headless=new', '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', ...args, 'about:blank'], { stdio: 'ignore' });
	let launchError;
	proc.on('error', (error) => { launchError = error; });
	let socket;
	const close = async () => {
		socket?.close();
		if (proc.exitCode === null && !launchError) {
			const stopped = new Promise((resolve) => proc.once('exit', resolve));
			proc.kill();
			await stopped;
		}
		rmSync(profile, { recursive: true, force: true });
	};
	try {
		let target;
		for (let i = 0; i < 60; i++) {
			if (launchError) throw launchError;
			try {
				const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
				target = targets.find((item) => item.type === 'page');
				if (target) break;
			} catch { /* wait for the local debugging endpoint */ }
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		if (!target) throw new Error('Chrome did not start. Set BROWSER_EXECUTABLE to your Chrome/Chromium path.');
		socket = new WebSocket(target.webSocketDebuggerUrl);
		await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
		let id = 0;
		const pending = new Map();
		const events = [];
		socket.addEventListener('message', (event) => {
			const message = JSON.parse(event.data);
			if (message.id && pending.has(message.id)) {
				const request = pending.get(message.id);
				pending.delete(message.id);
				message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
			} else if (message.method) events.push(message);
		});
		const send = (method, params = {}) => new Promise((resolve, reject) => {
			const next = ++id;
			pending.set(next, { resolve, reject });
			socket.send(JSON.stringify({ id: next, method, params }));
		});
		const evaluate = async (expression) => {
			const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
			if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
			return result.result.value;
		};
		return { send, evaluate, events, close, wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };
	} catch (error) { await close(); throw error; }
}
