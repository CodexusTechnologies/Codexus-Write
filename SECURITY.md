# Security Policy

Codexus Technologies takes the security of Codexus Write seriously.

## Reporting a vulnerability

Please do not open a public issue for security problems. Instead, use the **Report a vulnerability** button on the [Security tab](https://github.com/CodexusTechnologies/Codexus-Write/security) of this repository. We aim to reply within three working days.

## How Codexus Write protects you

* Documents are stored only on the user's device.
* All opened and pasted content is sanitised with DOMPurify before it is shown.
* A strict Content Security Policy blocks scripts from outside the app.
* The desktop app uses context isolation, a sandboxed renderer and no Node.js access in the page.
