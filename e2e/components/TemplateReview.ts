import type { Locator, Page } from '@playwright/test';

/** Starter menu cards and the review checklist (setup "Choose a starter menu" and Products → Add from template). */
export class TemplateReview {
  readonly page: Page;
  /** The open review, whichever template it is. */
  readonly root: Locator;
  readonly backButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('region', { name: /^Review / });
    this.backButton = this.root.getByRole('button', { name: 'Back' });
  }

  /** A template card, e.g. "Milktea shop", "Carinderia", "Our menu". */
  card(templateName: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${templateName}`) });
  }

  /** The review of one template, e.g. review('Our menu'). */
  review(templateName: string): Locator {
    return this.page.getByRole('region', { name: `Review ${templateName}` });
  }

  row(name: string): Locator {
    return this.root.getByRole('listitem').filter({ hasText: name });
  }

  checkbox(name: string): Locator {
    return this.root.getByRole('checkbox', { name, exact: true });
  }

  price(name: string): Locator {
    return this.root.getByLabel(`Price of ${name}`);
  }

  /** "Use this menu (4)" / "Add selected (2)". */
  submitButton(label: 'Use this menu' | 'Add selected', count: number): Locator {
    return this.root.getByRole('button', { name: `${label} (${count})` });
  }

  async open(templateName: string): Promise<void> {
    await this.card(templateName).click();
    await this.root.waitFor();
  }

  async untick(...names: string[]): Promise<void> {
    for (const n of names) await this.checkbox(n).uncheck();
  }

  async setPrice(name: string, pesos: string): Promise<void> {
    await this.price(name).fill(pesos);
  }

  async submit(label: 'Use this menu' | 'Add selected', count: number): Promise<void> {
    await this.submitButton(label, count).click();
  }

  async back(): Promise<void> {
    await this.backButton.click();
  }
}
