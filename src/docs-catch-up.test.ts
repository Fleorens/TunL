// T70: the changelog and the README's feature list name what batches 7 to 10 added, and AGENTS.md no longer
// says the documents are in French. The files are read through Vite (`?raw`): no Node API here.
import { expect, test } from "vitest";
import agents from "../AGENTS.md?raw";
import changelog from "../CHANGELOG.md?raw";
import readme from "../README.md?raw";

/** A text on one line, single spaces: a wrapped sentence still matches. */
function flat(text: string): string {
  return text.replace(/\s+/g, " ");
}

/** The section of the release that shipped batches 7 to 10 (0.2.0), up to the next version heading. */
function unreleased(): string {
  const start = changelog.indexOf("## [0.2.0]");
  const end = changelog.indexOf("\n## [", start + 1);
  return flat(changelog.slice(start, end === -1 ? undefined : end));
}

test("the changelog says what was added, changed and fixed since 0.1.0", () => {
  const text = unreleased();
  for (const heading of ["### Added", "### Changed", "### Fixed"]) {
    expect(text).toContain(heading);
  }
  for (const topic of [
    "whole folder as one transfer",
    "three at a time per tab",
    "edit a remote file",
    "reopen last time's tabs",
    "up to four panes",
    "Saved commands",
    "install a public key",
    "`rdp://`",
    "Closing the window with sessions open asks first",
    "Copr",
    "no longer creates two connections",
  ]) {
    expect(text).toContain(topic);
  }
});

test("the first release is still there, untouched", () => {
  expect(changelog).toContain("## [0.1.0] — 2026-10-23 — first preview");
  expect(changelog).toContain("[0.1.0]: https://github.com/Fleorens/TunL/releases/tag/v0.1.0");
});

test("the README's feature list names panes, saved commands, SSH keys and folder transfers", () => {
  const features = flat(readme.slice(readme.indexOf("## Features"), readme.indexOf("## Install")));
  for (const topic of [
    "**Panes**",
    "**Saved commands**",
    "**SSH keys**",
    "whole folders",
    "edit a remote file",
    "reopened at startup",
  ]) {
    expect(features).toContain(topic);
  }
});

test("AGENTS.md no longer says the documents are in French", () => {
  const text = flat(agents);
  expect(text).not.toContain("in French for now");
  expect(text).not.toContain("`docs/` are still in French");
  expect(text).toContain("Sheets up to T64d are still in French");
  expect(text).toContain("## Map of the documents ");
});
