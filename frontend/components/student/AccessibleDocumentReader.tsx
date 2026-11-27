"use client";

import { useEffect, useRef, useState } from "react";
import { buildBrfFallbackContent } from "@/lib/api-client";
import {
  getOrderedReadableBlocks,
  speakBlockSequence,
  speakSingleBlock,
} from "@/lib/speech";
import type { DocumentRecord, ExtractedBlock } from "@/types/document";

interface AccessibleDocumentReaderProps {
  documentRecord: DocumentRecord;
}

export default function AccessibleDocumentReader({
  documentRecord,
}: AccessibleDocumentReaderProps) {
  const orderedBlocks = getOrderedReadableBlocks(documentRecord);

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const blockRefs = useRef<Array<HTMLElement | null>>([]);
  const cancelSequenceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelSequenceRef.current?.();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function focusBlockAt(index: number) {
    const clamped = Math.max(0, Math.min(orderedBlocks.length - 1, index));
    setFocusedIndex(clamped);
    const el = blockRefs.current[clamped];
    el?.focus();
    const blk = orderedBlocks[clamped];
    if (blk) {
      setLiveAnnouncement(
        `Block ${clamped + 1} of ${orderedBlocks.length}: ${
          blk.headingLevel ?? blk.type
        }`,
      );
    }
  }

  function stopAllAudio() {
    cancelSequenceRef.current?.();
    cancelSequenceRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingAll(false);
    setSpeakingId(null);
  }

  function togglePlayFullDocument() {
    if (playingAll) {
      stopAllAudio();
      setLiveAnnouncement("Stopped full document audio.");
      return;
    }
    if (orderedBlocks.length === 0) return;

    cancelSequenceRef.current?.();
    setPlayingAll(true);
    setLiveAnnouncement(
      `Playing full document audio across ${orderedBlocks.length} blocks.`,
    );
    cancelSequenceRef.current = speakBlockSequence(orderedBlocks, 0, {
      onBlockStart: (idx, blk) => {
        setFocusedIndex(idx);
        setSpeakingId(blk.id);
        blockRefs.current[idx]?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      },
      onComplete: () => {
        setPlayingAll(false);
        setSpeakingId(null);
        cancelSequenceRef.current = null;
        setLiveAnnouncement("Finished reading full document.");
      },
      onError: () => {
        setPlayingAll(false);
        setSpeakingId(null);
        cancelSequenceRef.current = null;
      },
    });
  }

  function speakBlock(block: ExtractedBlock) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const wasThis = speakingId === block.id && !playingAll;
    stopAllAudio();
    if (wasThis) {
      return;
    }
    setSpeakingId(block.id);
    cancelSequenceRef.current = speakSingleBlock(block, {
      onComplete: () => {
        setSpeakingId(null);
        cancelSequenceRef.current = null;
      },
      onError: () => {
        setSpeakingId(null);
        cancelSequenceRef.current = null;
      },
    });
  }

  function handleContainerKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") {
      e.preventDefault();
      focusBlockAt(focusedIndex + 1);
    } else if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") {
      e.preventDefault();
      focusBlockAt(focusedIndex - 1);
    } else if (e.key.toLowerCase() === "h") {
      e.preventDefault();
      const nextHeadingIdx = orderedBlocks.findIndex(
        (b, idx) => idx > focusedIndex && b.type === "heading",
      );
      if (nextHeadingIdx !== -1) {
        focusBlockAt(nextHeadingIdx);
      } else {
        const firstHeading = orderedBlocks.findIndex(
          (b) => b.type === "heading",
        );
        if (firstHeading !== -1) focusBlockAt(firstHeading);
      }
    } else if (e.key.toLowerCase() === "e") {
      e.preventDefault();
      const nextEq = orderedBlocks.findIndex(
        (b, idx) => idx > focusedIndex && b.type === "equation",
      );
      if (nextEq !== -1) {
        focusBlockAt(nextEq);
      } else {
        const firstEq = orderedBlocks.findIndex((b) => b.type === "equation");
        if (firstEq !== -1) {
          focusBlockAt(firstEq);
        } else {
          setLiveAnnouncement("No equation blocks in this document.");
        }
      }
    } else if (e.key.toLowerCase() === "d") {
      e.preventDefault();
      const nextDiag = orderedBlocks.findIndex(
        (b, idx) => idx > focusedIndex && b.type === "diagram",
      );
      if (nextDiag !== -1) {
        focusBlockAt(nextDiag);
      } else {
        const firstDiag = orderedBlocks.findIndex((b) => b.type === "diagram");
        if (firstDiag !== -1) {
          focusBlockAt(firstDiag);
        } else {
          setLiveAnnouncement("No diagram blocks in this document.");
        }
      }
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault();
      const current = orderedBlocks[focusedIndex];
      if (current) speakBlock(current);
    } else if (e.key === "Escape") {
      stopAllAudio();
    }
  }

  return (
    <div onKeyDown={handleContainerKeyDown} className="space-y-5">
      {/* Screen-reader live announcement */}
      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Full Document Continuous Audio Player */}
      {orderedBlocks.length > 0 && (
        <section
          aria-label="Full document audio player"
          className="paper-card flex flex-wrap items-center justify-between gap-4 border-blue-200 bg-blue-50/70 px-5 py-4"
        >
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Full Document Audio
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {playingAll
                ? `Reading block ${focusedIndex + 1} of ${orderedBlocks.length} (Page ${orderedBlocks[focusedIndex]?.pageNumber ?? 1})`
                : `Listen to all ${orderedBlocks.length} blocks across ${documentRecord.totalPages} ${documentRecord.totalPages === 1 ? "page" : "pages"} continuously in one flow.`}
            </p>
          </div>
          <button
            type="button"
            onClick={togglePlayFullDocument}
            aria-pressed={playingAll}
            className={
              playingAll
                ? "inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800"
                : "sketch-button px-5 py-2.5 text-sm"
            }
          >
            <span>
              {playingAll ? "Stop Full Audio" : "Play Full Document Audio"}
            </span>
          </button>
        </section>
      )}

      {/* Keyboard Navigation Guide */}
      <section
        aria-label="Keyboard navigation shortcuts"
        className="paper-card flex flex-wrap items-center justify-between gap-3 bg-[#f2ece0] px-5 py-3 text-xs font-semibold text-[#211f1b]"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-extrabold uppercase tracking-wide">
            Keyboard navigation:
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              ↑ / ↓
            </kbd>{" "}
            or{" "}
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              J / K
            </kbd>{" "}
            Move between blocks
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              H
            </kbd>{" "}
            Heading
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              E
            </kbd>{" "}
            Equation
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              D
            </kbd>{" "}
            Diagram
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              R
            </kbd>{" "}
            Read aloud
          </span>
          <span>
            <kbd className="rounded border border-[#211f1b] bg-[#fffcf6] px-1.5 py-0.5 font-mono">
              Esc
            </kbd>{" "}
            Stop audio
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const brf = buildBrfFallbackContent(documentRecord);
              const blob = new Blob([brf], { type: "text/plain;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${documentRecord.title.replace(/[^a-z0-9]+/gi, "_")}.brf`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded-full border border-[#211f1b] bg-[#fffcf6] px-3 py-1 text-xs font-bold text-[#211f1b] transition-colors hover:bg-[#ffe08a]"
          >
            Download .BRF
          </button>
          <span className="rounded-full bg-[#fffcf6] px-3 py-1 font-bold">
            {orderedBlocks.length === 0
              ? "0 blocks"
              : `Block ${focusedIndex + 1} of ${orderedBlocks.length}`}
          </span>
        </div>
      </section>

      {/* Document Content Blocks */}
      {orderedBlocks.length === 0 ? (
        <div className="paper-card p-8 text-center text-sm font-semibold text-[#3b362f]">
          No extracted blocks are available for this document yet. If it was
          just uploaded or interrupted during processing, wait for parsing to
          finish in the Teacher Dashboard or select another published document.
        </div>
      ) : (
        <div className="space-y-4">
        {orderedBlocks.map((block, index) => {
          const isFocused = index === focusedIndex;
          const isSpeaking = speakingId === block.id;

          return (
            <article
              key={block.id}
              ref={(el) => {
                blockRefs.current[index] = el;
              }}
              tabIndex={0}
              onFocus={() => setFocusedIndex(index)}
              className={`paper-card p-5 transition-all focus:outline-none ${
                isFocused
                  ? "border-[#5b46b8] bg-[#fffcf6] ring-3 ring-[#5b46b8]/30"
                  : ""
              }`}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#3b362f]">
                  <span className="rounded-full bg-[#f2ece0] px-2.5 py-0.5 text-[#211f1b]">
                    Page {block.pageNumber}
                  </span>
                  <span>
                    {block.headingLevel
                      ? `Heading ${block.headingLevel}`
                      : block.type}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => speakBlock(block)}
                  className={`rounded-full border border-[#211f1b] px-3 py-1 text-xs font-bold transition-colors ${
                    isSpeaking
                      ? "bg-[#211f1b] text-[#ffe08a]"
                      : "bg-[#ffe08a] text-[#211f1b] hover:bg-[#ffd35c]"
                  }`}
                >
                  {isSpeaking ? "Stop audio" : "Read aloud"}
                </button>
              </div>

              {block.type === "heading" && block.headingLevel === "H1" && (
                <h2 className="ink-heading text-2xl sm:text-3xl text-[#211f1b]">
                  {block.content || (
                    <span className="text-base font-normal italic text-[#7c2d12]">
                      No OCR text extracted for this heading yet.
                    </span>
                  )}
                </h2>
              )}
              {block.type === "heading" && block.headingLevel === "H2" && (
                <h3 className="text-xl font-extrabold text-[#211f1b]">
                  {block.content || (
                    <span className="text-base font-normal italic text-[#7c2d12]">
                      No OCR text extracted for this heading yet.
                    </span>
                  )}
                </h3>
              )}
              {block.type === "heading" && block.headingLevel === "H3" && (
                <h4 className="text-lg font-bold text-[#211f1b]">
                  {block.content || (
                    <span className="text-base font-normal italic text-[#7c2d12]">
                      No OCR text extracted for this heading yet.
                    </span>
                  )}
                </h4>
              )}

              {block.type === "text" && (
                <p className="text-base leading-relaxed text-[#211f1b]">
                  {block.content || (
                    <span className="italic text-[#7c2d12]">
                      No OCR text extracted for this block yet.
                    </span>
                  )}
                </p>
              )}

              {block.type === "equation" && (
                <div className="space-y-2 rounded-2xl border border-[#d9d0c3] bg-[#f5f0ff]/60 p-4">
                  <p className="font-mono text-base font-bold text-[#4c1d95]">
                    {block.math?.latex || block.content || (
                      <span className="font-sans text-sm font-normal italic text-[#7c2d12]">
                        No equation OCR text extracted for this block yet.
                      </span>
                    )}
                  </p>
                  {block.math?.mathml && (
                    <div
                      aria-label="MathML equation"
                      className="overflow-x-auto rounded-lg bg-white/80 p-2 text-sm text-[#211f1b]"
                      dangerouslySetInnerHTML={{ __html: block.math.mathml }}
                    />
                  )}
                  {block.math?.nemeth && (
                    <p className="font-mono text-xs text-[#3b362f]">
                      <span className="font-bold">Nemeth Braille:</span>{" "}
                      {block.math.nemeth}
                    </p>
                  )}
                  {block.math?.spokenText && (
                    <p className="text-sm text-[#3b362f]">
                      <span className="font-bold">Spoken form:</span>{" "}
                      {block.math.spokenText}
                    </p>
                  )}
                </div>
              )}

              {block.type === "table" && block.table && (
                <div className="overflow-x-auto rounded-xl border border-[#d9d0c3]">
                  <table className="w-full border-collapse text-left text-sm">
                    <caption className="bg-[#f2ece0] px-4 py-2 text-left font-bold text-[#211f1b]">
                      {block.table.caption}
                    </caption>
                    <thead>
                      <tr className="border-b-2 border-[#211f1b] bg-[#faf7f0]">
                        {block.table.headers.map((header) => (
                          <th
                            key={header}
                            scope="col"
                            className="px-4 py-2.5 font-extrabold text-[#211f1b]"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4dccf]">
                      {block.table.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="bg-[#fffcf6]">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-4 py-2.5 text-[#211f1b]">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {block.type === "diagram" && (
                <div className="space-y-3 rounded-2xl border-2 border-[#d9d0c3] bg-[#fffbeb]/80 p-4">
                  <p className="text-base font-extrabold text-[#78350f]">
                    {block.diagram?.title ?? "Diagram Description"}
                  </p>
                  <p className="text-sm leading-relaxed text-[#211f1b]">
                    {block.diagram?.description ?? block.content}
                  </p>
                  {block.diagram?.nodesSummary &&
                    block.diagram.nodesSummary.length > 0 && (
                      <ul className="list-disc space-y-1 pl-5 text-sm text-[#3b362f]">
                        {block.diagram.nodesSummary.map((nodeDesc) => (
                          <li key={nodeDesc}>{nodeDesc}</li>
                        ))}
                      </ul>
                    )}
                  {block.diagram?.spiceNetlist && (
                    <details className="rounded-xl border border-[#d9d0c3] bg-[#fffcf6] p-3">
                      <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-[#211f1b]">
                        View SPICE Netlist (.cir)
                      </summary>
                      <pre className="mt-2 overflow-x-auto rounded-lg bg-[#211f1b] p-3 font-mono text-xs text-[#ffe08a]">
                        {block.diagram.spiceNetlist}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </article>
          );
        })}
        </div>
      )}
    </div>
  );
}
