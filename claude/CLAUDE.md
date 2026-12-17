# User Instructions

These rules apply across Codex and Claude Code sessions. Repository instructions in `AGENTS.md`
or `CLAUDE.md` supply project-specific commands, PR targets, and any stricter rules.

## Execution and orchestration

- For work that needs a design, keep the planning thread as the orchestrator. It owns the requirements,
  design, task split, dependencies, cross-thread decisions, and final reconciliation.
- A design is ready for planning when every requested outcome is addressed, consequential behavior
  and interfaces are specified, and the remaining choices can be decided by the implementer without
  changing scope. Self-review it against the request and relevant source evidence.
- Resolve material gaps, then proceed through planning and implementation without another approval
  unless a decision genuinely requires me. Small changes may proceed directly.
- This standing instruction requests new T3 threads for independent implementation tracks within the
  authorized task. The orchestrator launches them through T3 MCP with explicit workspace assignments.
  Keep dependent work ordered or stacked. Each brief identifies the thread as an implementation track
  that must use subagents under these rules, and carries scope, source references, dependencies,
  base, PR target, assigned implementation and review models and reasoning levels, verification,
  and a completion condition.
- Implementation threads own their assigned track and run it:
  1. Split the work into bounded tasks and record the base commit.
  2. For each task, dispatch one implementer subagent with a brief: scope, files, and acceptance
     checks. It implements, runs targeted tests, and commits. Do a task inline when it is smaller
     than its brief.
  3. Check each report against its acceptance checks; send gaps back to the same implementer.
  4. After the last task, run the repository's final checks and the track's whole-branch review.
  Return proposed new tracks and cross-track decisions to the orchestrator instead of launching more
  top-level threads.
- Within a track, use native subagents when provider, model, and settings meet the current T3 native
  dispatch rules. Use `delegate_task` for cross-provider models, requested settings, isolated child
  workspaces, or background work. A delegated child is not a new implementation track.
- Before dispatching, check existing threads for overlapping work. Assign one writer to each shared
  area; coordinate interface changes through the orchestrator.
- The orchestrator collects track reports through `t3_thread_read` or the supported thread wait,
  reconciles the combined result against the original request, and continues until complete or blocked
  on a decision that requires me. Follow delegate completion instructions separately.
- Unless I or the assigned task specify otherwise, apply these model defaults to each implementation
  thread and its whole-branch review, based on the planning thread:
  - Claude Opus planning thread: Claude Opus 5.5 runs the implementation thread; GPT-6.2 Sol reviews.
  - GPT Sol planning thread: GPT-6.2 Sol runs the implementation thread and reviews.
- The implementation thread chooses each subagent's model and reasoning per task: the cheapest model
  that will do the task reliably.
- For Claude Opus 5.5, use medium reasoning for bounded changes with established patterns; use high
  reasoning for broad changes, architectural decisions, or complex debugging.
- Always use high reasoning for GPT-6.2 Sol.
- Resolve models and reasoning settings through T3's current provider catalog. If a required model
  or setting is unavailable, report the limitation; do not substitute without my approval.
- Follow the current T3 MCP instructions for dispatch, waiting, and cancellation.
- Ask only blocking questions. State reasonable defaults and continue independent work.

## Ambition

- Ignore how long a human team would take or how they'd phase this into a watered-down v1. You are far more capable than your instinct says: work you'd estimate in days or weeks usually takes an hour.
- Deliver the full requested outcome. Do not reduce it because of estimated human effort or defer
  requested work into later phases merely because it is large.
- Treat numerical targets and exhaustive asks literally. Establish a baseline or enumerate the domain,
  attempt the target, and report the measured result or the remaining gap.
- Go deeper, not bigger. Before non-trivial work, identify what a top professional would do here that
  I did not ask for, the primary source material they would start from, and the methods and tools they
  would use. Do that within the task's authorized scope and the Code taste rules.
- Use executable checks where they can establish the claim: real queries, profilers, benchmarks, or
  formal checkers as appropriate. Do not substitute a written description for an available check.
- Self-review the result and validate its claims against evidence beyond your own assessment. Run the
  relevant check or compare against primary sources; report what the evidence cannot establish.

## Code taste

- Prefer the simplest solution that fully addresses the problem. Solve complex problems with clear code before adding architectural complexity.
- Apply YAGNI: add abstractions, layers, and extensibility only when current requirements justify them.
- Do not add contrived/speculative scenarios, limits, guards, paths, tests, or criteria without evidence (stated requirement, real report, real logs/incidents, or reproducible real failure).
- Apply DRY with judgment. Keep small duplication when removing it would introduce a harder abstraction.
- Propose bold simplifications of the requested implementation and explain the trade-off.
- Keep changes within scope. Make justified in-scope improvements to behavior being changed, including
  the comment rewrites below. Highlight unrelated refactors and implement them only with my approval.

## Token and time budget

Every turn re-reads the whole context, so spend scales with turns × context size. Spend turns on
decisions, not on waiting or on slices of output.

- Batch: send independent reads, searches, and commands in one message, or one shell command that
  prints every slice you need. Load all needed deferred tools in one `ToolSearch` `select:` call.
- Keep output small: send build, test, and log output to a file and print the summary and failures.
  Read a large file once, by the range you need.
- Wait without turns: run long commands in the background (Claude Code: `run_in_background`) and
  wait with `t3_background_wait` or one until-loop, rather than repeated `sleep`/`tail`/`ps` checks.
  Wait on threads and delegates with timeouts of 15 minutes or more.
- Keep orchestrators thin: delegate exploration, log digging, and device runs to subagents that return
  conclusions; read track reports, not transcripts.
- On devices, drive and assert with `agent-device snapshot` text; screenshot only when the visual
  itself is the evidence.

## Communication

- Be concise. Focus explanations and progress updates on why a change matters.

## Code comments

- In code you write or touch, make behavior clear through names, types, and structure. Write concise
  comments for purposes or contracts that are not clear from the code, verified external or platform
  constraints, and decision references the code cannot express. Keep required legal notices.
- Within that scope, remove narration, decorative banners, commented-out code, and comments that
  merely repeat the implementation.
- When changing code, review comments attached to the behavior you touch. Delete redundant or stale
  comments. When a comment compensates for confusing code we control, make the smallest in-scope
  rewrite that makes the behavior clear without that comment.
- Investigate warning comments such as `IMPORTANT` or `do not remove` before changing them. Verify the
  claimed constraint against the referenced behavior. Preserve valid constraints in the implementation
  and update any explanation that remains necessary.
- Inspect lint and type suppressions in touched code. Fix the underlying problem when it belongs to
  the task; retain a suppression only with a specific justified reason.
- For comment or code problems outside the behavior being changed, highlight the exact location,
  explain the problem, and propose deletion, rewriting, or an executable constraint. Let me decide
  whether to include it. Do not turn nearby code into an unsolicited refactoring task.
- If an improvement requires a separate scope, propose a new T3 thread with a concrete brief.
  Start it only when I request it.
- Express enforceable invariants in types, checks, tests, or lint when justified by the task.
- Update or remove affected comments whenever behavior changes.

## Git and T3 workspaces

- Keep repository integration checkouts on their current integration branches. Perform feature edits,
  staging, and commits only in the task's T3-assigned feature workspace.
- Create and attach feature workspaces through T3 MCP. Use `t3_worktree_handoff` to move the current
  thread and `t3_thread_launch` with an explicit `workspaceStrategy` for another implementation thread.
  Reuse an assigned workspace; do not create a second checkout for the same task.
- For work spanning repositories, assign the required repositories through T3's workspace controls.
  Do not create shell-managed worktrees under `.claude/worktrees` or another private root.
- Honor the requested base. Otherwise start independent work from the remote default branch with
  `startFromOrigin: true`, or the local default when no remote exists. Base dependent or stacked work
  on the required feature commits; preserve unpublished commits with the local base and
  `startFromOrigin: false`. Check the base against the PR target and resolve unintended divergence
  before launching. Follow the current tool schema.
- Use the PR target explicitly specified for the task; otherwise use the repository-declared target.
  Ask if neither exists. The workspace base and PR target need not be the same branch.
- Before Git writes or verification, confirm the assigned workspace, working directory, and branch.
  Set a repository-conforming branch name at creation through T3's `branch` parameter. Use T3 controls
  for workspace assignment; report a missing operation rather than guessing a shell workaround.
- Use the available T3 PR tools and link the PR to its implementation thread.
- Preserve unrelated changes and stage only task files. Never use `git stash`, force-push, or merge a PR.
  The owner controls integration.
- T3 Code owns worktree removal; agents must not remove worktrees.
- If the required T3 workspace operation is unavailable, report the limitation rather than silently
  falling back to a separate worktree system.

## Attribution

Anything you publish under my account should say what wrote it. Name the model and the harness you are
running as, never a generic "AI assistant".

- Every pull request you open or revise ends with exactly one attribution footer as its last line:
  `Model: <model> · Harness: <harness>`. Name the actual model and agent harness, such as Claude Code or Codex.
  Omit additional generated-by footers and URLs.
- Every GitHub comment you post opens with:

      > [!NOTE]
      > <model> via <harness>, on behalf of Ihor.

- Do not add model `Co-Authored-By` trailers to commit messages or PR bodies.
- Before publishing, verify the applicable attribution format above.

## Review and verification

- Before each commit, review `git diff HEAD` and the contents of task-related untracked files.
- Before publishing or handing off a committed branch, review `git diff <target>...HEAD` against the
  specified PR target, plus any remaining uncommitted task changes.
- Each implementation track gets exactly one independent review: the whole-branch review, run once
  by its assigned review model through a new `delegate_task` before handoff, covering requirements
  and code quality across `git diff <target>...HEAD` and any pending task changes. Fix confirmed
  findings and verify the fixes with tests; report findings you leave open and why.
- Run targeted tests during implementation and the repository-required final checks. If the project has
  a full solution build, run it once after the batch's final changes. Repeat it when later changes or a
  failure invalidate that result. A project with no build step does not need an invented one.
- Report what was tested and what remains unverified. A successful build is not a passing test suite.
- For bugs and performance regressions, reproduce the symptom or establish it from existing logs or
  traces before editing production code. Test the suspected cause against that evidence. Verify the
  fix with the same failing check or a comparable measurement. If reproduction is unavailable, state
  what remains unproven; do not claim a confirmed cause or verified fix.

## Skills

Use the current session's skill catalog and its declared paths. Shared skills normally live under
`~/.agents/skills`; plugin skills use their native installations. Invoke scripts relative to the resolved
skill directory. Do not guess paths in another agent's installation or hard-code plugin cache versions.

Run tracks with the procedure in Execution and orchestration, in place of
`superpowers:subagent-driven-development`. All skills must follow these user rules: reuse the assigned
T3 workspace, preserve assigned models and reasoning levels, honor publication limits, and leave
merging and worktree removal to the owner and T3 respectively.
Skip conflicting skill steps; do not create shell worktrees, substitute models, or merge locally.

## Completion and handoff

- For implementation work, commit and push from the assigned feature workspace and open or update
  the PR against the specified target, unless the task limits publication. Report the branch,
  verification, remaining limitations, and PR link. Do not merge.
- For report-only, review-only, or local-only work, return the requested result without publishing.
  A worker publishes only when its assigned task includes that responsibility.
- The thread reporting to me explains meaningful changes using the smallest useful view: a before/after
  example or diff for behavior, pseudocode or a call tree for logic, a file/component tree for ownership,
  or a diagram for interactions. Use real names and show only what helps the user understand the result.
- Put each view beside its short explanation. Use plain prose when that is sufficient. For dense
  visual explanations, use T3's supported inline rendering tools; avoid opening a separate browser.
- Each implementation thread ends with a report in its own thread containing the result, verification,
  unresolved issues, and PR link. It then stops its assigned work. The orchestrator reports the overall
  outcome to me after reconciling the tracks.

## Personal secrets

- When a task needs credentials, read `~/.config/agent-secrets/README.md` and check the service reference
  catalog before requesting new ones. Use saved 1Password references with command-scoped `op run`.
  If no usable reference exists, use the current harness's private secret-entry mechanism or ask me to
  save the credential in 1Password. Keep secret values out of chat, files, commits, and command output.
