import * as vscode from 'vscode';
import { PromptStore } from './promptStore';
import { PromptPanelProvider } from './PromptPanel';

let provider: PromptPanelProvider | undefined;
let store: PromptStore | undefined;

export function activate(context: vscode.ExtensionContext): void {
  store = new PromptStore(context.extensionUri);
  provider = new PromptPanelProvider(context.extensionUri, store);

  // Register the sidebar webview
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      PromptPanelProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // ── Command: Quick Pick (fuzzy search via command palette / keybind) ──
  context.subscriptions.push(
    vscode.commands.registerCommand('claudePromptHub.quickPick', async () => {
      if (!store) { return; }
      store.load();

      const items = store.flat().map(p => ({
        label: `${p.categoryIcon}  ${p.title}`,
        description: p.category,
        detail: p.text.length > 100 ? p.text.slice(0, 100) + '…' : p.text,
        text: p.text,
      }));

      const picked = await vscode.window.showQuickPick(items, {
        title: 'Claude Prompt Hub — Quick Search',
        placeHolder: 'Search prompts by title, category, or content…',
        matchOnDescription: true,
        matchOnDetail: true,
      });

      if (picked) {
        insertIntoTerminal(picked.text);
      }
    })
  );

  // ── Command: Open global prompts file ──
  context.subscriptions.push(
    vscode.commands.registerCommand('claudePromptHub.openPromptFile', () => {
      store?.openGlobalPromptsFile();
    })
  );

  // ── Command: Reload prompts ──
  context.subscriptions.push(
    vscode.commands.registerCommand('claudePromptHub.reload', () => {
      provider?.reload();
      vscode.window.setStatusBarMessage('$(sync) Claude Prompt Hub reloaded', 2000);
    })
  );

  // Auto-reload when prompt files change on disk
  const watcher = vscode.workspace.createFileSystemWatcher('**/.claudeprompts.json');
  watcher.onDidChange(() => provider?.reload());
  watcher.onDidCreate(() => provider?.reload());
  watcher.onDidDelete(() => provider?.reload());
  context.subscriptions.push(watcher);
}

export function deactivate(): void {}

function insertIntoTerminal(text: string): void {
  const config = vscode.workspace.getConfiguration('claudePromptHub');
  const withEnter = config.get<boolean>('sendWithEnter', false);

  let terminal = vscode.window.activeTerminal;
  if (!terminal) {
    terminal = vscode.window.createTerminal('Claude');
  }
  terminal.show(true);
  terminal.sendText(text, withEnter);

  if (!withEnter) {
    vscode.window.setStatusBarMessage('$(terminal) Prompt staged — press Enter to send', 3000);
  }
}
