import type { DocumentRecord, ExtractedBlock } from "@/types/document";

function normalizeMathSpeech(text: string): string {
  return text
    .replaceAll("≈", " approximately equals ")
    .replaceAll("≤", " is less than or equal to ")
    .replaceAll("≥", " is greater than or equal to ")
    .replaceAll("=", " equals ")
    .replaceAll("×", " times ")
    .replaceAll("÷", " divided by ")
    .replaceAll("−", " minus ")
    .replaceAll("²", " squared ")
    .replaceAll("³", " cubed ")
    .replaceAll("Ω", " ohms ")
    .replaceAll("Ω", " ohms ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Converts a structured layout block into plain-English spoken text
 * matching what screen readers and Web Speech TTS read to students.
 */
export function getSpeakableText(block: ExtractedBlock): string {
  if (block.type === "heading") {
    return `${block.headingLevel ?? "Heading"}: ${block.content || "Empty heading"}`;
  }
  if (block.type === "equation") {
    if (block.math?.spokenText) {
      return `Equation. ${block.math.spokenText}`;
    }
    return `Equation. ${normalizeMathSpeech(block.content || "No equation text extracted yet.")}`;
  }
  if (block.type === "table" && block.table) {
    const rowText = block.table.rows
      .map((r) =>
        r
          .map(
            (cell, i) =>
              `${block.table?.headers[i] ?? "Col"}: ${normalizeMathSpeech(cell)}`,
          )
          .join(", "),
      )
      .join(". ");
    return `Table: ${block.table.caption}. ${rowText}`;
  }
  if (block.type === "diagram" && block.diagram) {
    const nodeText = block.diagram.nodesSummary?.length
      ? ` Nodes: ${block.diagram.nodesSummary.join(". ")}`
      : "";
    return `Diagram: ${block.diagram.title}. ${block.diagram.description}${nodeText}`;
  }
  return normalizeMathSpeech(
    block.content || "No extracted text available for this block.",
  );
}

/** Returns non-rejected blocks sorted in natural page/reading order. */
export function getOrderedReadableBlocks(
  doc: DocumentRecord,
): ExtractedBlock[] {
  return [...doc.blocks]
    .filter((b) => b.verificationStatus !== "rejected")
    .sort((a, b) =>
      a.pageNumber !== b.pageNumber
        ? a.pageNumber - b.pageNumber
        : a.order - b.order,
    );
}

export interface SequenceCallbacks {
  onBlockStart?: (index: number, block: ExtractedBlock) => void;
  onComplete?: () => void;
  onError?: () => void;
}

const MAX_UTTERANCE_CHARS = 175;
const activeUtterances = new Set<SpeechSynthesisUtterance>();

/**
 * Splits long text into natural sentence/clause chunks <= MAX_UTTERANCE_CHARS
 * so Chromium/Edge/Web Speech APIs never hit silent ~15s / ~200-char cutoffs.
 */
export function splitSpeechChunks(
  text: string,
  maxChars = MAX_UTTERANCE_CHARS,
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushPiece = (piece: string) => {
    if (!current) {
      current = piece;
    } else if (current.length + 1 + piece.length <= maxChars) {
      current = `${current} ${piece}`;
    } else {
      chunks.push(current);
      current = piece;
    }
  };

  for (const sentence of sentences.length > 0 ? sentences : [cleaned]) {
    if (sentence.length <= maxChars) {
      pushPiece(sentence);
      continue;
    }

    // Split overly long sentences by comma/semicolon/pipe, then by words
    const clauses = sentence
      .split(/(?<=[,;|:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses.length > 0 ? clauses : [sentence]) {
      if (clause.length <= maxChars) {
        pushPiece(clause);
        continue;
      }
      for (const word of clause.split(/\s+/)) {
        if (!word) continue;
        if (word.length > maxChars) {
          if (current) {
            chunks.push(current);
            current = "";
          }
          for (let i = 0; i < word.length; i += maxChars) {
            chunks.push(word.slice(i, i + maxChars));
          }
        } else {
          pushPiece(word);
        }
      }
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

function isIgnorableSpeechError(errorCode?: string): boolean {
  return errorCode === "canceled" || errorCode === "interrupted";
}

function speakChunks(
  chunks: string[],
  onDone: () => void,
  onFatalError: () => void,
  isCancelled: () => boolean,
): void {
  const synth = window.speechSynthesis;
  let chunkIdx = 0;
  let errorCount = 0;

  const nextChunk = () => {
    if (isCancelled()) return;
    if (chunkIdx >= chunks.length) {
      onDone();
      return;
    }

    const chunk = chunks[chunkIdx++];
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.rate = 0.96;
    activeUtterances.add(utterance);

    let settled = false;
    const cleanup = () => {
      activeUtterances.delete(utterance);
      utterance.onend = null;
      utterance.onerror = null;
    };

    utterance.onend = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!isCancelled()) {
        nextChunk();
      }
    };

    utterance.onerror = (event) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (isCancelled() || isIgnorableSpeechError(event.error)) {
        return;
      }
      errorCount += 1;
      if (errorCount >= 3 && chunkIdx === 1) {
        onFatalError();
        return;
      }
      nextChunk();
    };

    synth.speak(utterance);
  };

  nextChunk();
}

/**
 * Speaks an ordered list of blocks continuously as one full document audio stream.
 * Splits each block into bounded chunks and retains utterances against GC.
 * Returns a cancel function.
 */
export function speakBlockSequence(
  blocks: ExtractedBlock[],
  startIndex = 0,
  callbacks?: SequenceCallbacks,
): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    callbacks?.onError?.();
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  if (blocks.length === 0 || startIndex >= blocks.length) {
    callbacks?.onComplete?.();
    return () => {};
  }

  let cancelled = false;
  let startTimer: number | null = null;
  let keepAliveTimer: number | null = null;

  const stopTimers = () => {
    if (startTimer !== null) {
      window.clearTimeout(startTimer);
      startTimer = null;
    }
    if (keepAliveTimer !== null) {
      window.clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  // Chromium pauses speech synthesis after ~15s unless nudged periodically
  keepAliveTimer = window.setInterval(() => {
    if (!cancelled && synth.speaking && !synth.paused) {
      synth.pause();
      synth.resume();
    }
  }, 10000);

  const speakAt = (idx: number) => {
    if (cancelled) return;
    if (idx >= blocks.length) {
      stopTimers();
      callbacks?.onComplete?.();
      return;
    }

    const blk = blocks[idx];
    const chunks = splitSpeechChunks(getSpeakableText(blk));
    if (chunks.length === 0) {
      speakAt(idx + 1);
      return;
    }

    callbacks?.onBlockStart?.(idx, blk);
    speakChunks(
      chunks,
      () => {
        if (!cancelled) {
          speakAt(idx + 1);
        }
      },
      () => {
        if (!cancelled) {
          cancelled = true;
          stopTimers();
          callbacks?.onError?.();
        }
      },
      () => cancelled,
    );
  };

  // Brief settle delay prevents Chromium from dropping the utterance right after cancel()
  startTimer = window.setTimeout(() => {
    startTimer = null;
    if (!cancelled) {
      speakAt(startIndex);
    }
  }, 50);

  return () => {
    cancelled = true;
    stopTimers();
    activeUtterances.clear();
    synth.cancel();
  };
}

/** Speaks a single block reliably using the chunked player. */
export function speakSingleBlock(
  block: ExtractedBlock,
  callbacks?: { onComplete?: () => void; onError?: () => void },
): () => void {
  return speakBlockSequence([block], 0, {
    onComplete: callbacks?.onComplete,
    onError: callbacks?.onError,
  });
}

/** Speaks plain text reliably using the chunked Web Speech player. */
export function speakText(
  text: string,
  callbacks?: { onComplete?: () => void; onError?: () => void },
): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    callbacks?.onError?.();
    return () => {};
  }

  const chunks = splitSpeechChunks(text);
  if (chunks.length === 0) {
    callbacks?.onComplete?.();
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  let cancelled = false;
  let startTimer: number | null = null;
  let keepAliveTimer: number | null = null;

  const stopTimers = () => {
    if (startTimer !== null) {
      window.clearTimeout(startTimer);
      startTimer = null;
    }
    if (keepAliveTimer !== null) {
      window.clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  keepAliveTimer = window.setInterval(() => {
    if (!cancelled && synth.speaking && !synth.paused) {
      synth.pause();
      synth.resume();
    }
  }, 10000);

  startTimer = window.setTimeout(() => {
    startTimer = null;
    if (cancelled) return;
    speakChunks(
      chunks,
      () => {
        if (!cancelled) {
          stopTimers();
          callbacks?.onComplete?.();
        }
      },
      () => {
        if (!cancelled) {
          cancelled = true;
          stopTimers();
          callbacks?.onError?.();
        }
      },
      () => cancelled,
    );
  }, 50);

  return () => {
    cancelled = true;
    stopTimers();
    activeUtterances.clear();
    synth.cancel();
  };
}
