import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface Prompt {
  title: string;
  text: string;
  tags?: string[];
}

export interface Category {
  name: string;
  icon: string;
  prompts: Prompt[];
}

export interface PromptLibrary {
  categories: Category[];
}

/**
 * Loads and merges prompts from three sources (in priority order):
 *  1. Bundled defaults (prompts/default-prompts.json in extension)
 *  2. Global user prompts (~/.claude/prompts.json)
 *  3. Per-project prompts (.claudeprompts.json in workspace root)
 *
 * Categories with the same name are merged. Per-project prompts appear first
 * within their category so project-specific ones are easy to find.
 */
export class PromptStore {
  private library: PromptLibrary = { categories: [] };

  constructor(private readonly extensionUri: vscode.Uri) {}

  load(): PromptLibrary {
    const sources = [
      this.loadDefaultPrompts(),
      this.loadGlobalPrompts(),
      this.loadProjectPrompts(),
    ];

    this.library = this.mergeLibraries(sources);
    return this.library;
  }

  get(): PromptLibrary {
    return this.library;
  }

  /** Flat list of all prompts for quick-pick search */
  flat(): Array<Prompt & { category: string; categoryIcon: string }> {
    return this.library.categories.flatMap(cat =>
      cat.prompts.map(p => ({
        ...p,
        category: cat.name,
        categoryIcon: cat.icon,
      }))
    );
  }

  globalPromptsPath(): string {
    const config = vscode.workspace.getConfiguration('claudePromptHub');
    const custom = config.get<string>('globalPromptsPath');
    if (custom && custom.trim()) {
      return custom.trim();
    }
    return path.join(os.homedir(), '.claude', 'prompts.json');
  }

  openGlobalPromptsFile(): void {
    const filePath = this.globalPromptsPath();
    if (!fs.existsSync(filePath)) {
      // Create a starter file
      const starter: PromptLibrary = {
        categories: [
          {
            name: 'My Prompts',
            icon: '★',
            prompts: [
              {
                title: 'Example prompt',
                text: 'Replace this with your own prompt text.',
                tags: ['example'],
              },
            ],
          },
        ],
      };
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(starter, null, 2), 'utf8');
    }
    vscode.commands.executeCommand('vscode.open', vscode.Uri.file(filePath));
  }

  openProjectPromptsFile(): void {
    const wsFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!wsFolder) {
      vscode.window.showWarningMessage('No workspace folder open.');
      return;
    }
    const filePath = path.join(wsFolder, '.claudeprompts.json');
    if (!fs.existsSync(filePath)) {
      const starter: PromptLibrary = {
        categories: [
          {
            name: 'Project Prompts',
            icon: '⚙',
            prompts: [
              {
                title: 'Project-specific prompt',
                text: 'Replace with your project prompt.',
                tags: ['project'],
              },
            ],
          },
        ],
      };
      fs.writeFileSync(filePath, JSON.stringify(starter, null, 2), 'utf8');
    }
    vscode.commands.executeCommand('vscode.open', vscode.Uri.file(filePath));
  }

  private loadDefaultPrompts(): PromptLibrary | null {
    try {
      const defaultPath = vscode.Uri.joinPath(
        this.extensionUri,
        'prompts',
        'default-prompts.json'
      ).fsPath;
      return this.readJsonFile(defaultPath);
    } catch {
      return null;
    }
  }

  private loadGlobalPrompts(): PromptLibrary | null {
    try {
      return this.readJsonFile(this.globalPromptsPath());
    } catch {
      return null;
    }
  }

  private loadProjectPrompts(): PromptLibrary | null {
    try {
      const wsFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!wsFolder) { return null; }
      const filePath = path.join(wsFolder, '.claudeprompts.json');
      return this.readJsonFile(filePath);
    } catch {
      return null;
    }
  }

  private readJsonFile(filePath: string): PromptLibrary | null {
    if (!fs.existsSync(filePath)) { return null; }
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as PromptLibrary;
  }

  private mergeLibraries(sources: Array<PromptLibrary | null>): PromptLibrary {
    const categoryMap = new Map<string, Category>();

    for (const lib of sources) {
      if (!lib) { continue; }
      for (const cat of lib.categories) {
        if (categoryMap.has(cat.name)) {
          // Merge prompts — new source prompts go first
          const existing = categoryMap.get(cat.name)!;
          existing.prompts = [...cat.prompts, ...existing.prompts];
        } else {
          categoryMap.set(cat.name, { ...cat, prompts: [...cat.prompts] });
        }
      }
    }

    return { categories: Array.from(categoryMap.values()) };
  }
}
