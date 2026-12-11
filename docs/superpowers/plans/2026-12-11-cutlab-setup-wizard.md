# CutLab rev4 — Setup Wizard Implementation Plan

> Executed inline (superpowers:executing-plans). Spec: docs/superpowers/specs/2026-12-07-cutlab-design.md §12

**Goal:** step-by-step new-shorts flow with AI-prefilled inputs.

## Tasks
1. Server: `ai/suggest.ts` (`suggest(id, {client})` → saves `suggestion.json`, adds cost); `prepare(id)` in pipeline (assemble/preprocess/transcribe/suggest → status `setup`; suggest failure → `setup` + `suggestError`); `POST /api/projects/prepare {clips}`; `POST /api/projects/:id/start {work, prompt, targetSec, style}`; detail includes `suggestion`. Tests: suggestion fields + recognized guess kept separate, PD attribution wins title, targetSec clamped to allowed, failure still reaches setup, start validates title and runs pipeline.
2. Web: stepper NewProject (steps 1–5, 다음/이전, AI 추천 badges, 추정 card with 적용, resume `#/new/:id`), Editor `setup` state link. Tests: navigation gating, prepare→poll→prefill, touched fields not overwritten, guess card applies, start call body.

3. Server: reference search (`youtube/search.ts`, `GET /api/youtube/search?q=`), `reference` saved via prepare and used in suggest + analyze prompt.
4. Server: `watchFolders` setting, `GET /api/folders/files`, `POST /api/library/local {path}` with realpath containment.
5. Web: reference search box and “내 폴더” tab in step 1; settings for folders.

## Review Focus
1. Clips changed after prepare → new prepare, never start with stale source.
2. Suggestion with invented title from scenes must not land in the title field.
3. targetSec suggestion outside allowed range for the selected total.
4. Suggest model failure → user can still continue manually.
5. Server restart while preparing → project shows error with retry (recoverInterrupted).
