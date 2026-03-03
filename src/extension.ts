import * as vscode from 'vscode';
import { execFile } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
    outputChannel = vscode.window.createOutputChannel('Terminal Error Sound');
    outputChannel.appendLine('Terminal Error Sound extension activated!');

    // ── Command: manually test the sound ──
    context.subscriptions.push(
        vscode.commands.registerCommand('terminal-error-sound.testSound', () => {
            outputChannel.appendLine('Test sound triggered via command palette');
            playSound(context);
            vscode.window.showInformationMessage('🔊 Playing terminal error sound!');
        })
    );

    // ── 1. Listen for shell execution end (VS Code ≥ 1.93) ──
    try {
        if (typeof vscode.window.onDidEndTerminalShellExecution === 'function') {
            context.subscriptions.push(
                vscode.window.onDidEndTerminalShellExecution((event) => {
                    const exitCode = event.exitCode;
                    outputChannel.appendLine(
                        `Shell execution ended – exitCode: ${exitCode}`
                    );
                    if (exitCode !== undefined && exitCode !== 0) {
                        outputChannel.appendLine('Non-zero exit code detected → playing sound');
                        playSound(context);
                    }
                })
            );
            outputChannel.appendLine('Registered onDidEndTerminalShellExecution listener ✔');
        } else {
            outputChannel.appendLine('onDidEndTerminalShellExecution not available');
        }
    } catch (err) {
        outputChannel.appendLine(`Error registering shell execution listener: ${err}`);
    }

    // ── 2. Task process end listener (npm scripts, build tasks, etc.) ──
    context.subscriptions.push(
        vscode.tasks.onDidEndTaskProcess((event) => {
            const exitCode = event.exitCode;
            outputChannel.appendLine(
                `Task "${event.execution.task.name}" ended – exitCode: ${exitCode}`
            );
            if (exitCode !== undefined && exitCode !== 0) {
                outputChannel.appendLine('Non-zero task exit code → playing sound');
                playSound(context);
            }
        })
    );
    outputChannel.appendLine('Registered task process listener ✔');

    vscode.window.showInformationMessage('Terminal Error Sound is active! ✔');
}

// ── Sound player with debounce ────────────────────────────────────────
let lastSoundTime = 0;
const DEBOUNCE_MS = 2000;

function playSound(context: vscode.ExtensionContext) {
    const now = Date.now();
    if (now - lastSoundTime < DEBOUNCE_MS) {
        outputChannel.appendLine('  (debounced – skipping sound)');
        return;
    }
    lastSoundTime = now;

    const config = vscode.workspace.getConfiguration('terminalErrorSound');
    const customPath = config.get<string>('soundFilePath') || '';

    // Priority 1: user-configured custom sound file
    if (customPath && fs.existsSync(customPath)) {
        outputChannel.appendLine(`Playing custom sound: ${customPath}`);
        playFile(customPath);
        return;
    }

    // Priority 2: bundled default sound inside extension
    const bundledSound = path.join(context.extensionPath, 'sounds', 'error.wav');
    if (fs.existsSync(bundledSound)) {
        outputChannel.appendLine(`Playing bundled sound: ${bundledSound}`);
        playFile(bundledSound);
        return;
    }

    // Priority 3: system beep via console
    outputChannel.appendLine('No sound file found – using console beep fallback');
    systemBeep();
}

function playFile(filePath: string) {
    if (process.platform === 'win32') {
        // Use Windows PowerShell (not Core) to access System.Media.SoundPlayer
        // Windows PowerShell lives at the fixed path below and always has System.Media
        const windowsPowerShell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        const escaped = filePath.replace(/'/g, "''");
        const psScript = `(New-Object System.Media.SoundPlayer '${escaped}').PlaySync()`;

        if (fs.existsSync(windowsPowerShell)) {
            execFile(windowsPowerShell, ['-NoProfile', '-Command', psScript], (err) => {
                if (err) {
                    outputChannel.appendLine(`Windows PowerShell playback failed: ${err.message}`);
                    systemBeep();
                }
            });
        } else {
            // If Windows PowerShell not found, try generic 'powershell'
            execFile('powershell', ['-NoProfile', '-Command', psScript], (err) => {
                if (err) {
                    outputChannel.appendLine(`PowerShell playback failed: ${err.message}`);
                    systemBeep();
                }
            });
        }
    } else if (process.platform === 'darwin') {
        execFile('afplay', [filePath]);
    } else {
        execFile('aplay', [filePath]);
    }
}

function systemBeep() {
    if (process.platform === 'win32') {
        // [console]::beep works on Windows PowerShell and pwsh
        execFile('powershell', ['-NoProfile', '-Command', '[console]::beep(1000,300); [console]::beep(1500,300)'], (err) => {
            if (err) {
                outputChannel.appendLine(`Console beep failed: ${err.message}`);
            }
        });
    } else {
        process.stdout.write('\x07');
    }
}

export function deactivate() { }
