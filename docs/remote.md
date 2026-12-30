# Remote control

Your AIs keep working on your computer. Your phone shows their screens and types for you, from anywhere.

## Set it up

1. Install [Tailscale](https://tailscale.com/download) on the computer and on the phone, and sign in with the same account. It is free for personal use.
2. On the computer: `lmr remote`. The first time, Tailscale may show a link to allow HTTPS for your network; open it, then run `lmr remote` again.
3. Scan the code with the phone. On the page, choose **Add to Home Screen** to keep it like an app.

The code works once, for ten minutes. Run `lmr remote` again for another phone.

## What you can do

- See each open chat: **Working**, **Waiting** or **Asks you**
- Read its screen, answer with a tap (Enter, Esc, arrows, 1, 2, 3, y, n), write to it, or stop it with Ctrl+C
- **Move** it to another account or another AI, with the conversation
- Start a new chat on the computer, in a folder you worked in before
- See every limit and when it resets

To let phones look but not type: `lmr remote on --view`.

## For supporters ♥

People who [support LimitRelay](../SPONSORS.md#for-supporters) get the full phone app:

- **Whole conversations** with a proper chat view, pictures, speech to text, recent chats, and new chats in any folder
- **A web link:** nothing to install on the phone, no Tailscale needed
- **The whole computer:** its screen, mouse and keyboard on your phone, for pop-ups and installs
- **Several computers** in one app
- **Notifications** when an AI needs you, also with the app closed
- **Phones with access:** rename, pause or limit each one
- **Settings** behind the gear at the top: the assistant, your phones and computers, and the app

We send you a key and a file. Put both in once:

```
lmr supporter <key>
lmr supporter <file>
```

## Good to know

- It shows chats opened through LimitRelay: `claude`, `codex` and the others after `lmr setup`. Desktop apps are not included.
- The computer must be on, awake and online. macOS is kept from falling asleep by itself while remote control is on, but closing a laptop's lid still puts it to sleep. On Windows and Linux, set this in the power settings.
- After restarting the computer, run `lmr remote` again. Paired phones stay paired.
- **Asks you** is read from the screen, so now and then it can be wrong.

## Is it safe?

Whoever holds your unlocked phone can type into your AI chats, and an AI can run commands. Lock your phone, and take a lost one out with `lmr remote forget all`. The page is never public, and nothing passes through a server of ours: [the details](../SECURITY.md#remote-control).

Without Tailscale, you can use another private way in that gives you HTTPS: pass its name with `lmr remote on --host=<name>` and send it to `127.0.0.1:47615`. Do not put that port on the open internet.

Turn it off: `lmr remote off`.
