"use client";

import { useState } from "react";
import { ANSWER_MAX_CHARS } from "@/src/lib/engine/constants";
import type { PlayerView, Side } from "@/src/lib/engine/types";

interface HostPlayerControlsProps {
  view: PlayerView;
  submitAnswer: (promptId: string, text: string) => boolean;
  vote: (battleId: string, choice: Side) => boolean;
}

export function HostPlayerControls({ view, submitAnswer, vote }: HostPlayerControlsProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyPrompt, setBusyPrompt] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ battleId: string; side: Side } | null>(null);
  const [voteBusy, setVoteBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendAnswer = (promptId: string, text: string) => {
    setBusyPrompt(promptId);
    const sent = submitAnswer(promptId, text);
    setBusyPrompt(null);
    setError(sent ? null : "Couldn't submit that answer. Check that the round is still open.");
  };

  const castVote = () => {
    const battle = view.battleVote;
    if (!battle || !selection || selection.battleId !== battle.battleId) return;
    setVoteBusy(true);
    const sent = vote(battle.battleId, selection.side);
    setVoteBusy(false);
    setError(sent ? null : "Couldn't lock in that vote. Check that voting is still open.");
  };
  const battle = view.phase === "battle_vote" ? view.battleVote : undefined;

  return (
    <section className="host-player-controls" aria-label="Your player controls">
      <p className="eyebrow">You&apos;re playing as</p>
      <h2>{view.you.name}</h2>
      {view.phase === "lobby" && <p>Waiting for the host to start the game.</p>}
      {view.phase === "answering" && view.answering && (
        <>
          <h3>Write your endings</h3>
          <div className="host-player-prompts">
            {view.answering.prompts.map(prompt => {
              const text = drafts[prompt.promptId] ?? "";
              return (
                <form
                  className="host-player-prompt"
                  key={prompt.promptId}
                  onSubmit={event => {
                    event.preventDefault();
                    sendAnswer(prompt.promptId, text);
                  }}
                >
                  <p>{prompt.text.replace("{blank}", "________")}</p>
                  {prompt.submitted ? (
                    <strong className="locked-label">✓ Locked in: {prompt.answerText}</strong>
                  ) : (
                    <>
                      <label htmlFor={`host-answer-${prompt.promptId}`}>Your ending</label>
                      <textarea
                        id={`host-answer-${prompt.promptId}`}
                        rows={2}
                        maxLength={ANSWER_MAX_CHARS}
                        value={text}
                        onChange={event => setDrafts(current => ({
                          ...current,
                          [prompt.promptId]: event.target.value,
                        }))}
                      />
                      <div className="host-player-answer-action">
                        <small>{[...text].length} / {ANSWER_MAX_CHARS}</small>
                        <button
                          className="button primary"
                          type="submit"
                          disabled={!text.trim() || busyPrompt === prompt.promptId}
                        >
                          {busyPrompt === prompt.promptId ? "Sending..." : "Send it"}
                        </button>
                      </div>
                    </>
                  )}
                </form>
              );
            })}
          </div>
        </>
      )}
      {view.phase === "battle_vote" && battle && (
        <>
          <h3>Battle {battle.index} of {battle.count}</h3>
          <p>{battle.promptText.replace("{blank}", "________")}</p>
          {battle.canVote ? (
            <>
              <div className="host-player-vote-options">
                {battle.options.map(option => (
                  <button
                    className={`button secondary ${selection?.battleId === battle.battleId && selection.side === option.side ? "selected" : ""}`}
                    type="button"
                    key={option.side}
                    aria-pressed={selection?.battleId === battle.battleId && selection.side === option.side}
                    onClick={() => {
                      setSelection({ battleId: battle.battleId, side: option.side });
                      setError(null);
                    }}
                  >
                    <b>Answer {option.side}</b>
                    <span>{option.text}</span>
                  </button>
                ))}
              </div>
              <button
                className="button primary"
                type="button"
                disabled={!selection || selection.battleId !== battle.battleId || voteBusy}
                onClick={castVote}
              >
                {voteBusy ? "Locking..." : "Lock in vote"}
              </button>
            </>
          ) : (
            <p className="waiting-banner" role="status">
              {battle.yourVote
                ? `Vote locked in: Answer ${battle.yourVote}.`
                : "You're in this battle, so you can't vote on it."}
            </p>
          )}
        </>
      )}
      {view.phase === "battle_reveal" && view.battleReveal && (
        <p className="waiting-banner" role="status">
          Your outcome: {view.battleReveal.yourOutcome.replace("_", " ")}.
        </p>
      )}
      {view.phase === "round_results" && view.roundResults && (
        <p className="waiting-banner" role="status">
          {view.roundResults.allTied
            ? "Everyone tied. Nobody is on the Shot List."
            : view.roundResults.youOnShotList
              ? "You're on the Shot List this round."
              : "You're safe this round."}
        </p>
      )}
      {view.phase === "game_over" && view.gameOver && (
        <p className="waiting-banner" role="status">
          {view.gameOver.isChampion
            ? "You're the Splash Champion!"
            : `You placed #${view.gameOver.youPlace}.`}
        </p>
      )}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </section>
  );
}
