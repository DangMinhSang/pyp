# Create, test, and publish a Polygon problem

This guide describes the source version in this checkout. A previously installed npm package or downloaded executable does not include these changes until a new release is published.

## Desktop workflow

1. Open **Settings**, add a Polygon API profile, and test its connection. Keep the API secret private.
2. Open **Local Workspace**, choose an empty folder, and enter the problem name, statement languages, time limit, and memory limit.
3. Choose a checker preset. Leave the Polygon libraries option enabled to include an offline copy of `testlib.h` and its license, plus starter validator, generator, and solution sources.
4. Initialize the workspace. Replace the sample statement, solution, generator, and tests with your problem. The initial workspace is an A+B example, not a finished problem.
5. Use the publish action to create a Polygon problem and upload the workspace, or enter an existing problem ID to update it. Confirm creation only when you intend to create a real remote problem.
6. Inspect the per-step result. Review and test the problem on Polygon before committing the working copy or building a package.

Creation saves the new Polygon ID in the local manifest before uploading. Subsequent attempts reuse that ID, including after a partial upload failure. Do not delete it to retry an upload. If remote creation succeeds but saving the manifest fails, retain the ID from the error message and select it explicitly.

## CLI workflow

Set up a profile first. Omitting `--secret` prompts for it without displaying its contents:

```sh
pyp auth add default --key YOUR_API_KEY
pyp auth test
pyp init ./my-problem --name my-problem --langs vi,en,zh --checker tokens
```

Edit the workspace, then explicitly create and upload a new Polygon problem:

```sh
pyp publish ./my-problem --create
```

Repeat a publish without `--create` to update the ID saved in `problem.json`:

```sh
pyp publish ./my-problem
```

The existing explicit-ID workflow remains available:

```sh
pyp push 123456 ./my-problem
pyp push 123456 ./my-problem --commit --message "Review completed"
```

Do not put real API secrets into a script, shell history, screenshots, or a repository. Profiles are local files, not an encrypted credential vault.

## Choose a checker

| Preset | Intended answer format |
| --- | --- |
| `tokens` | Words/tokens in order, ignoring separating whitespace |
| `exact` | Lines, preserving significant whitespace; not binary byte comparison |
| `integers` | An ordered sequence of signed 64-bit integers |
| `integer` | One signed 32-bit integer |
| `float-4` | Real numbers, absolute/relative tolerance `1e-4` |
| `float-6` | Real numbers, absolute/relative tolerance `1e-6` |
| `float-9` | Real numbers, absolute/relative tolerance `1e-9` |
| `yes-no` | A YES/NO answer; adapt the starter statement, solution, and samples |
| `custom` | A local `checker.cpp` you can modify for nonstandard answers |

Read the selected checker's upstream source before relying on edge-case behavior. A custom checker must reject invalid participant output, handle jury answers correctly, and have both accepting and rejecting tests.

## Included libraries and local testing

The bundled Polygon/testlib development assets are pinned to an upstream revision with license/provenance information in the initialized folder. Initialization does not download code or require network access. Standard Polygon checkers and `testlib.h` are local development assets; Polygon already provides them, so they need not be uploaded as duplicate files.

A C++ compiler is not bundled. Install a compatible compiler separately and follow the generated local build instructions. Compile with the workspace root on the include path (`-I .`) so helper sources can find `testlib.h`.

Before publishing, verify at least the following:

- The statement, validator bounds, main solution, and samples describe the same problem.
- Every sample has both input and the intended answer.
- Generators are deterministic for a fixed seed and produce valid inputs.
- Correct solutions pass and deliberately incorrect solutions fail.
- Floating-point tolerances, interactive protocol, and scoring match the chosen checker.

## Share a problem

Open a Polygon problem, then its information/access panel. Enter an existing Polygon username and select **READ** or **READ / WRITE**. The API value for the latter is `WRITE`.

Permission changes take effect immediately; they are not part of a working-copy commit. Removing a direct entry does not remove access inherited through a group. The API cannot assign `OWNER`, change an owner, or edit `@group` entries. Listing access accepts effective WRITE access, but changing permissions requires direct WRITE or OWNER access; Polygon can reject a mutation even when its access list is visible.

Never grant WRITE access to an untrusted user: that user can modify the problem and may change other direct permissions. Revocation requires confirmation in the app.
