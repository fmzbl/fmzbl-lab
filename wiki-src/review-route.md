# Turn a diff into a review plan

A review starts with a question nobody likes answering: which changed files actually need a human look? A Cedron Lab plugin answers it in one line. Feed it the output of `git diff --cached --name-only` and every path comes back with a task. A hook in Cedron prepares the checklist, and the same hook runs from the terminal, the UI and Scheduler tools.

The rule below is short enough to read in a minute. It is a pattern worth copying: change paths in, tasks out, with the policy kept next to the project instead of in someone's head.

The steps go in order. First try the rule on one path, then read the code that produced the task, then feed it a real staged change. Each section adds one idea and ends with a command whose output you can check.

## Make it yours

Give the rule a folder and a task. The browser runs the matching expression in Cedron on the paths below. No repository access is needed. The exported file adds a Cedron Lab hook around the same rule. It works independently of the longer example later on this page.

<div id="route-builder"></div>

Save the generated file in a practice folder. Use the current Cedron Lab CLI to check the manifest and call it on a path. Change the sample path to match your own rule.

```sh
cedron-lab plugin check my-review.cedr
cedron-lab plugin try my-review.cedr run release/invoice-batch.cedr
```

To review a staged diff with this version, install it with `cedron-lab plugin install my-review.cedr` in a project where the name is available. Run `git diff --cached --name-only | cedron-lab plugin pipe my-review run`. A file outside the rule receives a general review task. You can uninstall it with `cedron-lab plugin remove my-review`.

## Try a single path

Download [review-route.cedr](assets/guides/review-route.cedr). Run these commands in the folder where you saved it. The path at the end is sample text. The plugin never opens that file.

```sh
cedron-lab plugin check review-route.cedr
cedron-lab plugin try review-route.cedr run release/invoice-batch.cedr
```

Expect the following output.

```text
review-route ok
- [ ] Verify the release checklist and rollback plan · release/invoice-batch.cedr
```

The separator in the task line is an em dash typed by the plugin itself. That punctuation appears on a few pages where the output is quoted literally; the prose around it avoids the character.

## Read the rule

{{source:review-route.cedr}}

The outer `let` defines a small prefix checker. It compares the lengths first so a one-character path is safe to test. The first matching branch wins. The last branch asks for a human decision on unfamiliar files. Only blank lines disappear.

## Connect it to Git

Check the project registry with `cedron-lab plugin list`. If another plugin already uses this name, try this in a fresh project. Install from the repository root where you want to run the command.

```sh
cedron-lab plugin install review-route.cedr
printf '%s\n' release/invoice-batch.cedr docs/release-notes.md check-invoice.sh | cedron-lab plugin pipe review-route run
```

The preview should give you three tasks. Now run it on the actual staged change from [the invoice validation exercise](wiki-first-fix.html), in the same repository.

```sh
git diff --cached --name-only | cedron-lab plugin pipe review-route run
```

Copy the output into your review description. If it’s empty, run `git status --short`. The command only sees staged changes. To review the last commit instead, use `git diff --name-only HEAD~1 HEAD` on a branch with at least two commits.

This is a line-based review aid. Git may quote unusual paths. A rename, generated file or path containing a newline deserves a look at the full diff. No task is executed automatically.

## Add your own rule

Suppose the team adds a payments service under `release/payments/`. Put these clauses before the general release rule. The more specific prefix must come first.

```cedr
((starts? "release/payments/") "Check duplicate charges and failed refunds")
((starts? "design/") "Check keyboard navigation and narrow screens")
```

Bump the manifest version to `0.2.0`. Test both the new case and a neighboring file before updating the installed copy.

```sh
cedron-lab plugin try review-route.cedr run release/payments/refund.cedr
cedron-lab plugin try review-route.cedr run release/invoice-batch.cedr
cedron-lab plugin update review-route.cedr
```

The first case should mention refunds and the second should still mention the release checklist. To remove this project installation, run `cedron-lab plugin remove review-route`.

## Save the evidence

Keep the checklist with the staged diff or paste it into the review description. When the review is complete, [record the release evidence](wiki-release-desk.html) before you ship.
