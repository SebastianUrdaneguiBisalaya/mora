# Releasing

## New version

1. Set the same version in `apps/desktop/src-tauri/tauri.conf.json` and in
   `[workspace.package]` of `Cargo.toml`, and merge it.
2. In the same pull request, write what changed in
   `apps/desktop/release-notes/<version>.md`: one list under `## English` and
   another under `## Español`. The app shows the one of its language before
   downloading, as plain text.
3. Tag that commit and push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

4. The [release workflow](../.github/workflows/release.yml) builds every
   installer, one after another, into a draft release.
5. Review the draft on GitHub and publish it. Only then do installed copies see
   the update.

If a build fails, run the failed jobs again; the draft is reused.

## Signing key

Updates are only installed if they are signed with Mora's private key. This is
Tauri's own signature, not Apple notarization or OS code signing.

Create it once:

```sh
bun run --cwd apps/desktop tauri signer generate -w ~/.tauri/mora.key
```

- `~/.tauri/mora.key` is private. Never commit or share it. Back it up with its
  password: without them, installed copies can never be updated again.
- `~/.tauri/mora.key.pub` is public. Its content is `plugins.updater.pubkey` in
  `apps/desktop/src-tauri/tauri.conf.json`.

## GitHub secrets

The release build reads the key from two repository secrets:

```sh
gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/mora.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

## Building update files

`tauri.release.conf.json` turns on the signed update files. It is separate so
that a normal `make build` needs no key:

```sh
bun run build --config src-tauri/tauri.release.conf.json
```

It expects `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` in the environment.

## What the app downloads

The app reads `latest.json` from the latest published release. Drafts are
invisible to it, so nothing reaches users until the release is published.

Each download must be signed for the version it says it is
(`requireSignedVersion`), so an older one cannot be offered as new.

## Trying the update dialog

`make try-update` runs the app in development with a made-up new version, and
`make try-update bad=1` with a download that Mora did not sign. In development
restarting installs nothing; that step can only be tried with two releases.
