export interface Assistant {
  id: string;
  name: string;
  url: string;
  /** Opens with the prompt already in the message box. Undocumented by most, so the page also offers a copy button. */
  fill?: (prompt: string) => string;
}

/**
 * Checked December 2026. ChatGPT and Claude read ?q=. Gemini ignores it, and Copilot loses it at sign-in.
 * Nothing is published for Muse. Those three get copy, open, paste.
 * https://dev.to/davidgomezdev/how-to-open-chatgpt-claude-gemini-perplexity-and-mistral-with-a-prompt-from-a-link-tested-5db
 */
export const ASSISTANTS: Assistant[] = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/', fill: (p) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/new', fill: (p) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' },
  { id: 'copilot', name: 'Copilot', url: 'https://copilot.microsoft.com/' },
  { id: 'muse', name: 'Muse', url: 'https://muse.ai/' },
  { id: 'other', name: 'Another assistant', url: '' },
];
