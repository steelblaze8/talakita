/** Settings → Cloud sync (HANDOFF_E9 §6): sign-in, store, members, sign-out. */
import type { Locator, Page } from '@playwright/test';

export class CloudSync {
  readonly root: Locator;
  readonly email: Locator;
  readonly sendCodeButton: Locator;
  readonly code: Locator;
  readonly signInButton: Locator;
  readonly cancelButton: Locator;
  readonly error: Locator;
  readonly signedInAs: Locator;
  readonly status: Locator;
  readonly storeName: Locator;
  readonly createStoreButton: Locator;
  readonly uploadSummary: Locator;
  readonly store: Locator;
  readonly members: Locator;
  readonly inviteEmail: Locator;
  readonly inviteRole: Locator;
  readonly sendInviteButton: Locator;
  readonly notice: Locator;
  readonly signOutButton: Locator;
  readonly confirmSignOutButton: Locator;
  readonly signOutNote: Locator;

  constructor(page: Page) {
    this.root = page.getByRole('region', { name: 'Cloud sync' });
    this.email = this.root.getByLabel('Email', { exact: true });
    this.sendCodeButton = this.root.getByRole('button', { name: 'Send code' });
    this.code = this.root.getByLabel('Code', { exact: true });
    this.signInButton = this.root.getByRole('button', { name: 'Sign in', exact: true });
    this.cancelButton = this.root.getByRole('button', { name: 'Cancel' });
    this.error = this.root.getByRole('alert');
    this.signedInAs = this.root.getByText(/^Signed in as/);
    this.status = this.root.getByTestId('sync-status');
    this.storeName = this.root.getByLabel('Store name');
    this.createStoreButton = this.root.getByRole('button', { name: 'Create store' });
    this.uploadSummary = this.root.getByTestId('upload-summary');
    this.store = this.root.getByTestId('sync-store');
    this.members = this.root.getByRole('list', { name: 'Members' });
    this.inviteEmail = this.root.getByLabel('Invite by email');
    this.inviteRole = this.root.getByLabel('Role');
    this.sendInviteButton = this.root.getByRole('button', { name: 'Send invite' });
    this.notice = this.root.getByRole('status').filter({ hasText: /Invitation sent/ });
    this.signOutButton = this.root.getByRole('button', { name: 'Sign out…' });
    this.confirmSignOutButton = this.root.getByRole('group', { name: 'Sign out?' }).getByRole('button', { name: 'Sign out', exact: true });
    this.signOutNote = this.root.getByRole('group', { name: 'Sign out?' });
  }

  /** "Join <store>" on an invitation. */
  joinButton(storeName: string): Locator {
    return this.root.getByRole('button', { name: `Join ${storeName}` });
  }

  member(email: string): Locator {
    return this.members.getByRole('listitem').filter({ hasText: email });
  }

  removeButton(email: string): Locator {
    return this.root.getByRole('button', { name: `Remove ${email}` });
  }

  async requestCode(email: string): Promise<void> {
    await this.email.fill(email);
    await this.sendCodeButton.click();
  }

  async enterCode(code: string): Promise<void> {
    await this.code.fill(code);
    await this.signInButton.click();
  }

  /** Email → code → signed in. */
  async signIn(email: string, code: string): Promise<void> {
    await this.requestCode(email);
    await this.enterCode(code);
  }

  async createStore(name?: string): Promise<void> {
    if (name !== undefined) await this.storeName.fill(name);
    await this.createStoreButton.click();
  }

  async invite(email: string, role: 'Staff' | 'Owner' = 'Staff'): Promise<void> {
    await this.inviteEmail.fill(email);
    await this.inviteRole.selectOption(role.toLowerCase());
    await this.sendInviteButton.click();
  }

  async signOut(): Promise<void> {
    await this.signOutButton.click();
    await this.confirmSignOutButton.click();
  }
}
