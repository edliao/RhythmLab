(function (root) {
  'use strict';

  // =========================================================================
  // 1. Canonical Rhythm Data Model & Exact Rational Validation
  // =========================================================================
  // 48 integer units per quarter-note beat => 192 units per 4/4 bar.
  // Eighth triplet = 24 * 2 / 3 = 16 units (3 * 16 = 48 = 1 beat).
  // Quarter triplet = 48 * 2 / 3 = 32 units (3 * 32 = 96 = 2 beats).
  const UNITS_PER_BEAT = 48;
  const UNITS_PER_BAR = 192;
  const BASE_DURATION_UNITS = {
    w: 192,
    wr: 192,
    hd: 144,
    hdr: 144,
    h: 96,
    hr: 96,
    qd: 72,
    qdr: 72,
    q: 48,
    qr: 48,
    '8d': 36,
    '8dr': 36,
    '8': 24,
    '8r': 24,
  };

  function getEventUnits(ev) {
    const base = BASE_DURATION_UNITS[ev.duration];
    if (!base) {
      throw new Error('Unsupported VexFlow duration: ' + ev.duration);
    }
    if (ev.tuplet) {
      const num = ev.tuplet.numNotes || 3;
      const occ = ev.tuplet.notesOccupied || 2;
      const scaled = (base * occ) / num;
      if (!Number.isInteger(scaled)) {
        throw new Error('Non-integer tuplet duration for ' + ev.duration);
      }
      return scaled;
    }
    return base;
  }

  /**
   * Compiles a 2-bar question object (compatible with future MusicXML/MuseScore importers),
   * mathematically verifying that each bar sums to exactly 4 beats (192 units) and
   * deriving exact onset beat positions in [0, 8).
   */
  function compileAndValidateQuestion(raw) {
    if (!raw || !Array.isArray(raw.bars) || raw.bars.length !== 2) {
      throw new Error('Question ' + (raw && raw.id) + ' must define exactly 2 bars.');
    }

    const compiledBars = [];
    const allEvents = [];
    const expectedOnsets = [];
    const expectedNotes = [];
    let tiedFromPrev = false;

    raw.bars.forEach((barEvents, barIdx) => {
      let barUnits = 0;
      const compiledBar = [];

      barEvents.forEach((ev, noteIdx) => {
        const units = getEventUnits(ev);
        const beatStart = (barIdx * UNITS_PER_BAR + barUnits) / UNITS_PER_BEAT;
        const beatDuration = units / UNITS_PER_BEAT;
        const isRest = ev.duration.endsWith('r');
        const isTiedFromPrev = tiedFromPrev;
        const isOnset = !isRest && !isTiedFromPrev;

        if (isRest && ev.tieToNext) {
          throw new Error('Rest cannot tie to next note in Q' + raw.id);
        }

        const compiledEvent = {
          barIndex: barIdx,
          noteIndex: noteIdx,
          globalIndex: allEvents.length,
          duration: ev.duration,
          units: units,
          beatStart: beatStart,
          beatDuration: beatDuration,
          isRest: isRest,
          tieToNext: Boolean(ev.tieToNext),
          isTiedFromPrev: isTiedFromPrev,
          isOnset: isOnset,
          tuplet: ev.tuplet ? { numNotes: ev.tuplet.numNotes || 3, notesOccupied: ev.tuplet.notesOccupied || 2 } : null,
          tupletGroup: ev.tupletGroup || null,
          onsetIndex: isOnset ? expectedOnsets.length : -1,
        };

        if (isOnset) {
          expectedOnsets.push(beatStart);
          expectedNotes.push({ beat: beatStart, durationBeats: beatDuration });
        } else if (isTiedFromPrev && expectedNotes.length > 0) {
          expectedNotes[expectedNotes.length - 1].durationBeats += beatDuration;
        }

        tiedFromPrev = Boolean(ev.tieToNext);
        barUnits += units;
        compiledBar.push(compiledEvent);
        allEvents.push(compiledEvent);
      });

      if (barUnits !== UNITS_PER_BAR) {
        throw new Error(
          'Q' + raw.id + ' Bar ' + (barIdx + 1) + ' sums to ' + (barUnits / UNITS_PER_BEAT) + ' beats (expected 4).'
        );
      }

      compiledBars.push(compiledBar);
    });

    if (tiedFromPrev) {
      throw new Error('Q' + raw.id + ' ends with an unresolved tieToNext.');
    }

    if (Array.isArray(raw.expectedOnsets)) {
      if (raw.expectedOnsets.length !== expectedOnsets.length) {
        throw new Error('Q' + raw.id + ' expectedOnsets length mismatch.');
      }
      for (let i = 0; i < expectedOnsets.length; i++) {
        if (Math.abs(raw.expectedOnsets[i] - expectedOnsets[i]) > 1e-6) {
          throw new Error('Q' + raw.id + ' expectedOnsets mismatch at index ' + i);
        }
      }
    }

    return {
      id: raw.id,
      title: raw.title,
      difficulty: raw.difficulty,
      subtitle: raw.subtitle,
      bars: compiledBars,
      allEvents: allEvents,
      expectedOnsets: expectedOnsets,
      expectedNotes: expectedNotes,
    };
  }

  // 10 Progressive Questions in 4/4 Time
  const RAW_QUESTIONS = [
    // Q1–Q3: Easy (quarter notes, half notes, quarter rests)
    {
      id: 1,
      title: 'Steady Quarters & Half Notes',
      difficulty: 'Easy',
      subtitle: 'Count 1–2–3–4 steadily. Hold half notes silently—clap only on the start of each note.',
      bars: [
        [{ duration: 'q' }, { duration: 'q' }, { duration: 'h' }],
        [{ duration: 'h' }, { duration: 'q' }, { duration: 'q' }],
      ],
    },
    {
      id: 2,
      title: 'Quarter Rests on the Beat',
      difficulty: 'Easy',
      subtitle: 'Leave silence on each quarter rest (Beat 2 in Bar 1, Beat 3 in Bar 2).',
      bars: [
        [{ duration: 'q' }, { duration: 'qr' }, { duration: 'q' }, { duration: 'q' }],
        [{ duration: 'q' }, { duration: 'q' }, { duration: 'qr' }, { duration: 'q' }],
      ],
    },
    {
      id: 3,
      title: 'Half Notes & Breathing Room',
      difficulty: 'Easy',
      subtitle: 'Feel the half-note pulse and keep steady time across the barline rest.',
      bars: [
        [{ duration: 'h' }, { duration: 'qr' }, { duration: 'q' }],
        [{ duration: 'q' }, { duration: 'qr' }, { duration: 'h' }],
      ],
    },

    // Q4–Q6: Medium (eighth-note pairs, dotted quarter notes, eighth rests)
    {
      id: 4,
      title: 'Eighth-Note Pairs',
      difficulty: 'Medium',
      subtitle: 'Subdivide "1 & 2 & 3 & 4 &" for crisp, even eighth-note pairs.',
      bars: [
        [{ duration: 'q' }, { duration: '8' }, { duration: '8' }, { duration: 'q' }, { duration: 'q' }],
        [{ duration: '8' }, { duration: '8' }, { duration: 'q' }, { duration: '8' }, { duration: '8' }, { duration: 'q' }],
      ],
    },
    {
      id: 5,
      title: 'Dotted Quarter Groove',
      difficulty: 'Medium',
      subtitle: 'A dotted quarter note lasts 1.5 beats, putting the next eighth note on the "&" of Beat 2 or 3.',
      bars: [
        [{ duration: 'qd' }, { duration: '8' }, { duration: 'q' }, { duration: 'q' }],
        [{ duration: 'q' }, { duration: 'qd' }, { duration: '8' }, { duration: 'q' }],
      ],
    },
    {
      id: 6,
      title: 'Off-Beat Eighth Rests',
      difficulty: 'Medium',
      subtitle: 'Wait through each eighth rest and catch the upbeat ("&") cleanly.',
      bars: [
        [{ duration: 'q' }, { duration: '8r' }, { duration: '8' }, { duration: 'q' }, { duration: '8' }, { duration: '8' }],
        [{ duration: '8r' }, { duration: '8' }, { duration: 'q' }, { duration: 'qd' }, { duration: '8' }],
      ],
    },

    // Q7–Q10: Hard (syncopation, ties across beats/barlines, quarter & eighth triplets)
    {
      id: 7,
      title: 'Classic Syncopation',
      difficulty: 'Hard',
      subtitle: 'Accent the off-beat quarter notes between the eighths without rushing.',
      bars: [
        [{ duration: '8' }, { duration: 'q' }, { duration: '8' }, { duration: 'q' }, { duration: 'q' }],
        [{ duration: 'q' }, { duration: '8' }, { duration: 'q' }, { duration: '8' }, { duration: 'q' }],
      ],
    },
    {
      id: 8,
      title: 'Ties Across Beats & Barline',
      difficulty: 'Hard',
      subtitle: 'Tied notes are held, NOT re-clapped! Do not clap on Beat 3 of Bar 1 or Beat 1 of Bar 2.',
      bars: [
        [
          { duration: 'q' },
          { duration: '8' },
          { duration: '8', tieToNext: true },
          { duration: 'q' },
          { duration: 'q', tieToNext: true },
        ],
        [{ duration: 'q' }, { duration: 'q' }, { duration: '8' }, { duration: '8' }, { duration: 'q' }],
      ],
    },
    {
      id: 9,
      title: 'Eighth-Note Triplets',
      difficulty: 'Hard',
      subtitle: 'Fit three even claps into the space of one beat ("trip-uh-let").',
      bars: [
        [
          { duration: 'q' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1t1' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1t1' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1t1' },
          { duration: 'q' },
          { duration: 'q' },
        ],
        [
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t1' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t1' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t1' },
          { duration: 'q' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t2' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t2' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2t2' },
          { duration: 'q' },
        ],
      ],
    },
    {
      id: 10,
      title: 'Quarter Triplets & Barline Tie Finale',
      difficulty: 'Hard',
      subtitle: 'Three quarter notes across two beats, a tie over the barline, and an eighth-note triplet.',
      bars: [
        [
          { duration: 'q', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1qt' },
          { duration: 'q', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1qt' },
          { duration: 'q', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b1qt' },
          { duration: '8' },
          { duration: '8' },
          { duration: 'q', tieToNext: true },
        ],
        [
          { duration: '8' },
          { duration: '8' },
          { duration: 'q' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2et' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2et' },
          { duration: '8', tuplet: { numNotes: 3, notesOccupied: 2 }, tupletGroup: 'b2et' },
          { duration: 'q' },
        ],
      ],
    },
  ];

  const QUESTIONS = RAW_QUESTIONS.map(compileAndValidateQuestion);

  // =========================================================================
  // 2. Beat Formatting & Pure Scoring / Anti-Spam Engine
  // =========================================================================
  const ON_TIME_WINDOW_MS = 120;
  const EARLY_LATE_WINDOW_MS = 220;
  const COOLDOWN_MS = 130;

  function formatBeatPosition(beatVal) {
    const clamped = Math.max(0, Math.min(7.999, beatVal));
    const barNum = clamped < 4 ? 1 : 2;
    const inBar = clamped - (barNum - 1) * 4;
    const beatInt = Math.floor(inBar + 1e-6);
    const frac = inBar - beatInt;

    let sub = '';
    if (Math.abs(frac) < 0.08) {
      sub = '';
    } else if (Math.abs(frac - 0.5) < 0.08) {
      sub = ' &';
    } else if (Math.abs(frac - 1 / 3) < 0.08) {
      sub = ' (trip-2)';
    } else if (Math.abs(frac - 2 / 3) < 0.08) {
      sub = ' (trip-3)';
    } else {
      sub = ' +' + Math.round(frac * 100) + '%';
    }
    return 'Bar ' + barNum + ' · Beat ' + (beatInt + 1) + sub;
  }

  function computeMedian(nums) {
    if (!nums || nums.length === 0) return 0;
    const sorted = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /**
   * Fits a bounded (+/- 6% BPM) adaptive pulse grid using Theil-Sen median pairwise slope
   * so gradual rushing/dragging across unaccompanied bars doesn't unfairly fail later beats,
   * while still catching single mistimed notes or wild tempo drift beyond +/- 6%.
   */
  function estimateAdaptiveGrid(expectedBeats, calibratedHits, bpm) {
    const beatMs = 60000 / bpm;
    const nominal = {
      boundedBeatMs: beatMs,
      anchoredOffsetMs: 0,
      rawEstimatedBpm: bpm,
      driftPercent: 0,
      tempoTrend: 'steady',
      usedAdaptive: false,
    };

    if (!expectedBeats || expectedBeats.length < 3 || !calibratedHits || calibratedHits.length < 3) {
      nominal.tempoTrend = 'unknown';
      return nominal;
    }

    const prelimPairs = [];
    for (let e = 0; e < expectedBeats.length; e++) {
      const nomMs = expectedBeats[e] * beatMs;
      for (let d = 0; d < calibratedHits.length; d++) {
        const diff = calibratedHits[d] - nomMs;
        if (Math.abs(diff) <= 260) {
          prelimPairs.push({ e: e, d: d, abs: Math.abs(diff) });
        }
      }
    }
    prelimPairs.sort((a, b) => a.abs - b.abs);

    const usedE = new Set();
    const usedD = new Set();
    const matched = [];
    prelimPairs.forEach((p) => {
      if (!usedE.has(p.e) && !usedD.has(p.d)) {
        usedE.add(p.e);
        usedD.add(p.d);
        matched.push({ x: expectedBeats[p.e], y: calibratedHits[p.d] });
      }
    });

    if (matched.length < 3) {
      nominal.tempoTrend = 'unknown';
      return nominal;
    }

    matched.sort((a, b) => a.x - b.x);
    const beatSpan = matched[matched.length - 1].x - matched[0].x;
    if (beatSpan < 1.5) {
      nominal.tempoTrend = 'unknown';
      return nominal;
    }

    const slopes = [];
    for (let i = 0; i < matched.length; i++) {
      for (let j = i + 1; j < matched.length; j++) {
        const dx = matched[j].x - matched[i].x;
        if (dx >= 1.0) {
          slopes.push((matched[j].y - matched[i].y) / dx);
        }
      }
    }

    if (slopes.length === 0) {
      nominal.tempoTrend = 'unknown';
      return nominal;
    }

    const fittedBeatMs = computeMedian(slopes);
    const minBeatMs = beatMs / 1.06; // +6% BPM max
    const maxBeatMs = beatMs / 0.94; // -6% BPM max
    const boundedBeatMs = Math.min(maxBeatMs, Math.max(minBeatMs, fittedBeatMs));

    const residuals = matched.map((p) => p.y - boundedBeatMs * p.x);
    const medResidual = computeMedian(residuals);
    const anchoredOffsetMs = Math.min(80, Math.max(-80, medResidual));

    const fittedBpm = 60000 / fittedBeatMs;
    const rawEstimatedBpm = Math.round(fittedBpm);
    const driftPercent = ((fittedBpm - bpm) / bpm) * 100;

    let tempoTrend = 'steady';
    if (driftPercent >= 3) {
      tempoTrend = 'rushing';
    } else if (driftPercent <= -3) {
      tempoTrend = 'dragging';
    }

    return {
      boundedBeatMs: boundedBeatMs,
      anchoredOffsetMs: anchoredOffsetMs,
      rawEstimatedBpm: rawEstimatedBpm,
      driftPercent: Math.round(driftPercent * 10) / 10,
      tempoTrend: tempoTrend,
      usedAdaptive: true,
    };
  }

  /**
   * Evaluates raw detected clap/tap timestamps (ms relative to Bar 1 Beat 1) against
   * a compiled question's expected onset times using Approach B bounded adaptive pulse.
   */
  function evaluateAttempt(question, rawDetectedMs, bpm, latencyOffsetMs) {
    const beatMs = 60000 / bpm;
    const twoBarMs = beatMs * 8;

    const calibratedAll = rawDetectedMs.map((t) => t - latencyOffsetMs);
    const calibratedHits = calibratedAll
      .filter((t) => t >= -EARLY_LATE_WINDOW_MS && t <= twoBarMs + EARLY_LATE_WINDOW_MS)
      .sort((a, b) => a - b);

    const grid = estimateAdaptiveGrid(question.expectedOnsets, calibratedHits, bpm);
    const expectedMs = question.expectedOnsets.map((b) => grid.anchoredOffsetMs + b * grid.boundedBeatMs);

    const onsetOutcomes = expectedMs.map((expMs, idx) => ({
      onsetIndex: idx,
      beat: question.expectedOnsets[idx],
      expectedMs: expMs,
      detectedMs: null,
      deltaMs: null,
      rawDeltaMs: null,
      status: 'missed',
    }));

    const matchedExp = new Set();
    const matchedDet = new Set();

    // Pass 1: Greedy closest match within +/- 120 ms (On Time)
    const pass1Pairs = [];
    for (let e = 0; e < expectedMs.length; e++) {
      for (let d = 0; d < calibratedHits.length; d++) {
        const delta = calibratedHits[d] - expectedMs[e];
        if (Math.abs(delta) <= ON_TIME_WINDOW_MS) {
          pass1Pairs.push({ e: e, d: d, delta: delta, abs: Math.abs(delta) });
        }
      }
    }
    pass1Pairs.sort((a, b) => a.abs - b.abs);
    pass1Pairs.forEach((p) => {
      if (!matchedExp.has(p.e) && !matchedDet.has(p.d)) {
        matchedExp.add(p.e);
        matchedDet.add(p.d);
        onsetOutcomes[p.e].status = 'on_time';
        onsetOutcomes[p.e].detectedMs = calibratedHits[p.d];
        onsetOutcomes[p.e].deltaMs = Math.round(p.delta);
        onsetOutcomes[p.e].rawDeltaMs = Math.round(calibratedHits[p.d] - question.expectedOnsets[p.e] * beatMs);
      }
    });

    // Pass 2: Remaining matches within +/- 220 ms (Early / Late)
    const pass2Pairs = [];
    for (let e = 0; e < expectedMs.length; e++) {
      if (matchedExp.has(e)) continue;
      for (let d = 0; d < calibratedHits.length; d++) {
        if (matchedDet.has(d)) continue;
        const delta = calibratedHits[d] - expectedMs[e];
        if (Math.abs(delta) <= EARLY_LATE_WINDOW_MS) {
          pass2Pairs.push({ e: e, d: d, delta: delta, abs: Math.abs(delta) });
        }
      }
    }
    pass2Pairs.sort((a, b) => a.abs - b.abs);
    pass2Pairs.forEach((p) => {
      if (!matchedExp.has(p.e) && !matchedDet.has(p.d)) {
        matchedExp.add(p.e);
        matchedDet.add(p.d);
        onsetOutcomes[p.e].status = p.delta < 0 ? 'early' : 'late';
        onsetOutcomes[p.e].detectedMs = calibratedHits[p.d];
        onsetOutcomes[p.e].deltaMs = Math.round(p.delta);
        onsetOutcomes[p.e].rawDeltaMs = Math.round(calibratedHits[p.d] - question.expectedOnsets[p.e] * beatMs);
      }
    });

    const extraHits = [];
    for (let d = 0; d < calibratedHits.length; d++) {
      if (!matchedDet.has(d)) {
        const ms = calibratedHits[d];
        const beat = Math.max(0, Math.min(7.99, (ms - grid.anchoredOffsetMs) / grid.boundedBeatMs));
        extraHits.push({
          detectedMs: Math.round(ms),
          beat: beat,
          reason: classifyExtraHitReason(question, beat),
        });
      }
    }

    let onTimeCount = 0;
    let earlyLateCount = 0;
    let missedCount = 0;
    onsetOutcomes.forEach((o) => {
      if (o.status === 'on_time') onTimeCount++;
      else if (o.status === 'early' || o.status === 'late') earlyLateCount++;
      else missedCount++;
    });

    const failedExtraClaps = extraHits.length > 0;
    const scorePercent = failedExtraClaps
      ? 0
      : Math.round((onTimeCount / Math.max(1, expectedMs.length)) * 100);

    let overallStatus = 'needs_practice';
    if (failedExtraClaps) {
      overallStatus = 'failed_extra';
    } else if (scorePercent === 100) {
      overallStatus = 'perfect';
    } else if (scorePercent >= 80) {
      overallStatus = 'passed';
    }

    return {
      questionId: question.id,
      bpm: bpm,
      latencyOffsetMs: latencyOffsetMs,
      expectedCount: expectedMs.length,
      detectedCount: calibratedHits.length,
      onTimeCount: onTimeCount,
      earlyLateCount: earlyLateCount,
      missedCount: missedCount,
      extraCount: extraHits.length,
      failedExtraClaps: failedExtraClaps,
      scorePercent: scorePercent,
      overallStatus: overallStatus,
      onsetOutcomes: onsetOutcomes,
      extraHits: extraHits,
      tempoTrend: grid.tempoTrend,
      rawEstimatedBpm: grid.rawEstimatedBpm,
      driftPercent: grid.driftPercent,
      effectiveBeatMs: grid.boundedBeatMs,
    };
  }

  function classifyExtraHitReason(question, hitBeat) {
    if (!question || !Array.isArray(question.allEvents)) return 'extra';
    for (let i = 0; i < question.allEvents.length; i++) {
      const ev = question.allEvents[i];
      if (ev.isTiedFromPrev && Math.abs(hitBeat - ev.beatStart) <= 0.28) {
        return 'tied_note';
      }
    }
    for (let i = 0; i < question.allEvents.length; i++) {
      const ev = question.allEvents[i];
      if (ev.isRest && hitBeat >= ev.beatStart - 0.2 && hitBeat <= ev.beatStart + ev.beatDuration - 0.05) {
        return 'rest';
      }
    }
    return 'extra';
  }

  function isBetterResult(candidate, currentBest) {
    if (!currentBest) return true;
    if (candidate.scorePercent !== currentBest.scorePercent) {
      return candidate.scorePercent > currentBest.scorePercent;
    }
    if (candidate.failedExtraClaps !== currentBest.failedExtraClaps) {
      return !candidate.failedExtraClaps;
    }
    return candidate.onTimeCount > currentBest.onTimeCount;
  }

  // Export pure core helpers if running under Node for unit verification
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      UNITS_PER_BEAT: UNITS_PER_BEAT,
      UNITS_PER_BAR: UNITS_PER_BAR,
      QUESTIONS: QUESTIONS,
      compileAndValidateQuestion: compileAndValidateQuestion,
      evaluateAttempt: evaluateAttempt,
      classifyExtraHitReason: classifyExtraHitReason,
      isBetterResult: isBetterResult,
      formatBeatPosition: formatBeatPosition,
    };
  }

  // Stop here when loaded in Node (no DOM)
  if (typeof document === 'undefined') {
    return;
  }

  // =========================================================================
  // 3. Application State & Persistence
  // =========================================================================
  const SETTINGS_KEY = 'rhythmlab_settings_v1';

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return {};
      return JSON.parse(raw) || {};
    } catch (_) {
      return {};
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          bpm: state.bpm,
          threshold: state.threshold,
          latencyOffsetMs: state.latencyOffsetMs,
          inputMode: state.inputMode,
          showTimingMs: state.showTimingMs,
          colorblindMode: state.colorblindMode,
        })
      );
    } catch (_) {
      // Ignore storage errors in private mode
    }
  }

  const saved = loadSettings();

  const state = {
    view: 'setup', // 'setup' | 'quiz' | 'summary'
    currentQuestionIdx: 0,
    bpm: clampNum(saved.bpm || 100, 60, 130),
    threshold: clampNum(saved.threshold || 0.22, 0.05, 0.8),
    latencyOffsetMs: clampNum(saved.latencyOffsetMs !== undefined ? saved.latencyOffsetMs : 0, -150, 250),
    inputMode: saved.inputMode === 'spacebar' ? 'spacebar' : 'mic',
    showTimingMs: Boolean(saved.showTimingMs),
    colorblindMode: Boolean(saved.colorblindMode),

    micReady: false,
    testingMic: false,
    testClapCount: 0,
    calibrating: false,

    mode: 'idle', // 'idle' | 'previewing' | 'recording' | 'calibrating'
    latestResults: {}, // questionId -> evaluationResult (in-session only)
    bestResults: {}, // questionId -> best evaluationResult (in-session only)
    notationRender: null, // { svgEl, playheadEl, anchors }
  };

  function clampNum(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  // =========================================================================
  // 4. DOM Elements
  // =========================================================================
  const els = {
    brandHomeBtn: document.getElementById('brand-home-btn'),
    bpmDownBtn: document.getElementById('bpm-down-btn'),
    bpmUpBtn: document.getElementById('bpm-up-btn'),
    bpmInput: document.getElementById('bpm-input'),
    colorblindToggleBtn: document.getElementById('colorblind-toggle-btn'),
    colorblindToggleText: document.getElementById('colorblind-toggle-text'),
    audioStatusPill: document.getElementById('audio-status-pill'),
    audioStatusText: document.getElementById('audio-status-text'),

    setupView: document.getElementById('setup-view'),
    quizView: document.getElementById('quiz-view'),
    summaryView: document.getElementById('summary-view'),
    setupInputModeDesc: document.getElementById('setup-input-mode-desc'),
    inputModeBtns: document.querySelectorAll('[data-input-mode]'),

    enableMicBtn: document.getElementById('enable-mic-btn'),
    testMicBtn: document.getElementById('test-mic-btn'),
    micBadge: document.getElementById('mic-badge'),
    micErrorMsg: document.getElementById('mic-error-msg'),
    micMeterFill: document.getElementById('mic-meter-fill'),
    micThresholdMarker: document.getElementById('mic-threshold-marker'),
    micLevelPct: document.getElementById('mic-level-pct'),
    thresholdSlider: document.getElementById('threshold-slider'),
    thresholdValueLabel: document.getElementById('threshold-value-label'),
    testClapPill: document.getElementById('test-clap-pill'),
    testClapCounter: document.getElementById('test-clap-counter'),

    calBadge: document.getElementById('cal-badge'),
    calBadgeMs: document.getElementById('cal-badge-ms'),
    calBpmLabel: document.getElementById('cal-bpm-label'),
    calibrateBtn: document.getElementById('calibrate-btn'),
    calLeadinNums: document.querySelectorAll('#cal-leadin .cal-leadin-num'),
    calBeats: document.querySelectorAll('#cal-beats .cal-beat'),
    calStatusText: document.getElementById('cal-status-text'),
    calOffsetsList: document.getElementById('cal-offsets-list'),
    latencySlider: document.getElementById('latency-slider'),
    latencyInput: document.getElementById('latency-input'),
    startQuizBtn: document.getElementById('start-quiz-btn'),
    skipSetupBtn: document.getElementById('skip-setup-btn'),

    quizHomeBtn: document.getElementById('quiz-home-btn'),
    questionCounter: document.getElementById('question-counter'),
    difficultyPill: document.getElementById('difficulty-pill'),
    questionTitle: document.getElementById('question-title'),
    questionSubtitle: document.getElementById('question-subtitle'),
    questionNav: document.getElementById('question-nav'),
    notationSpecLabel: document.getElementById('notation-spec-label'),
    liveClapIndicator: document.getElementById('live-clap-indicator'),
    liveClapLabel: document.getElementById('live-clap-label'),
    vexflowOutput: document.getElementById('vexflow-output'),
    vexflowError: document.getElementById('vexflow-error'),

    leadinNums: document.querySelectorAll('#leadin-indicator .leadin-num'),
    phaseStatusText: document.getElementById('phase-status-text'),
    beatCells: document.querySelectorAll('#beat-progress-panel .beat-cell'),
    progressRailFill: document.getElementById('progress-rail-fill'),

    previewBtn: document.getElementById('preview-btn'),
    recordBtn: document.getElementById('record-btn'),
    retryBtn: document.getElementById('retry-btn'),
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    quizMicWarning: document.getElementById('quiz-mic-warning'),
    openSetupInlineBtn: document.getElementById('open-setup-inline-btn'),
    shortcutHint: document.getElementById('shortcut-hint'),

    resultPanel: document.getElementById('result-panel'),
    resultStatusBadge: document.getElementById('result-status-badge'),
    resultBestBadge: document.getElementById('result-best-badge'),
    resultTempoBadge: document.getElementById('result-tempo-badge'),
    resultSummaryNote: document.getElementById('result-summary-note'),
    showTimingToggle: document.getElementById('show-timing-toggle'),
    statOntime: document.getElementById('stat-ontime'),
    statOff: document.getElementById('stat-off'),
    statMissed: document.getElementById('stat-missed'),
    statExtraLabel: document.getElementById('stat-extra-label'),
    statExtra: document.getElementById('stat-extra'),
    resultBeatsList: document.getElementById('result-beats-list'),

    summaryHomeBtn: document.getElementById('summary-home-btn'),
    sumAvgScore: document.getElementById('sum-avg-score'),
    sumOnsets: document.getElementById('sum-onsets'),
    sumPassed: document.getElementById('sum-passed'),
    sumExtraFails: document.getElementById('sum-extra-fails'),
    summaryTableBody: document.getElementById('summary-table-body'),
    restartQuizBtn: document.getElementById('restart-quiz-btn'),
    recalibrateBtn: document.getElementById('recalibrate-btn'),
  };

  // =========================================================================
  // 5. VexFlow Single-Line Rhythm Renderer + Playhead & Feedback Overlay
  // =========================================================================
  const SVG_W = 820;
  const SVG_H = 175;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const STANDARD_STATUS_COLORS = {
    on_time: '#059669',
    early: '#d97706',
    late: '#d97706',
    missed: '#dc2626',
    extra: '#9333ea',
  };

  const COLORBLIND_STATUS_COLORS = {
    on_time: '#0369a1',
    early: '#b45309',
    late: '#b45309',
    missed: '#be123c',
    extra: '#1e293b',
  };

  function getStatusColors() {
    return state.colorblindMode ? COLORBLIND_STATUS_COLORS : STANDARD_STATUS_COLORS;
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach((k) => el.setAttribute(k, String(attrs[k])));
    return el;
  }

  function beatToX(anchors, beat) {
    if (!anchors || anchors.length === 0) return 80;
    if (beat <= anchors[0].beat) return anchors[0].x;
    const last = anchors[anchors.length - 1];
    if (beat >= last.beat) return last.x;

    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (beat >= a.beat && beat <= b.beat) {
        const span = b.beat - a.beat;
        if (span <= 1e-6) return a.x;
        const t = (beat - a.beat) / span;
        return a.x + t * (b.x - a.x);
      }
    }
    return last.x;
  }

  function renderQuestionNotation(question, evaluationResult) {
    els.vexflowOutput.innerHTML = '';
    els.vexflowError.classList.add('hidden');
    state.notationRender = null;

    if (typeof Vex === 'undefined' || !Vex.Flow) {
      els.vexflowError.textContent = 'VexFlow failed to load from CDN. Check your internet connection and reload.';
      els.vexflowError.classList.remove('hidden');
      return;
    }

    const VF = Vex.Flow;

    try {
      const renderer = new VF.Renderer(els.vexflowOutput, VF.Renderer.Backends.SVG);
      renderer.resize(SVG_W, SVG_H);
      const context = renderer.getContext();

      const stave1 = new VF.Stave(16, 36, 414);
      stave1.addClef('percussion').addTimeSignature('4/4');
      stave1.setEndBarType(VF.Barline.type.SINGLE);

      const stave2 = new VF.Stave(430, 36, 374);
      stave2.setBegBarType(VF.Barline.type.NONE);
      stave2.setEndBarType(VF.Barline.type.END);

      const singleLineConfig = [
        { visible: false },
        { visible: false },
        { visible: true },
        { visible: false },
        { visible: false },
      ];
      stave1.setConfigForLines(singleLineConfig);
      stave2.setConfigForLines(singleLineConfig);

      stave1.setContext(context).draw();
      stave2.setContext(context).draw();

      const statusColors = getStatusColors();
      const staves = [stave1, stave2];
      const noteMap = new Array(question.allEvents.length);
      const barTuplets = [[], []];
      const barBeams = [[], []];
      const voices = [];

      question.bars.forEach((barEvents, barIdx) => {
        const stave = staves[barIdx];
        const staveNotes = [];

        barEvents.forEach((ev) => {
          const noteOpts = {
            keys: ['b/4'],
            duration: ev.duration,
          };
          if (!ev.isRest) {
            noteOpts.stem_direction = VF.Stem.UP;
          }
          const staveNote = new VF.StaveNote(noteOpts);

          if (ev.duration.includes('d')) {
            VF.Dot.buildAndAttach([staveNote], { all: true });
          }

          if (evaluationResult && ev.isOnset) {
            const outcome = evaluationResult.onsetOutcomes[ev.onsetIndex];
            if (outcome && statusColors[outcome.status]) {
              const color = statusColors[outcome.status];
              staveNote.setStyle({ fillStyle: color, strokeStyle: color });
            }
          }

          staveNotes.push(staveNote);
          noteMap[ev.globalIndex] = staveNote;
        });

        // 1. Build tuplets BEFORE voice.addTickables so ticks rescale cleanly
        let i = 0;
        while (i < barEvents.length) {
          const groupKey = barEvents[i].tupletGroup;
          if (groupKey) {
            const groupNotes = [];
            let isQuarterTriplet = barEvents[i].duration.startsWith('q');
            let j = i;
            while (j < barEvents.length && barEvents[j].tupletGroup === groupKey) {
              groupNotes.push(staveNotes[j]);
              if (barEvents[j].duration.startsWith('q')) {
                isQuarterTriplet = true;
              }
              j++;
            }
            barTuplets[barIdx].push(
              new VF.Tuplet(groupNotes, {
                num_notes: 3,
                notes_occupied: 2,
                bracketed: isQuarterTriplet,
                ratioed: false,
              })
            );
            // Beam eighth-note triplets
            if (!isQuarterTriplet && groupNotes.length > 1) {
              barBeams[barIdx].push(new VF.Beam(groupNotes));
            }
            i = j;
          } else {
            i++;
          }
        }

        // 2. Beam consecutive non-tuplet eighth notes within the same beat
        let k = 0;
        while (k < barEvents.length) {
          const ev = barEvents[k];
          if (!ev.tupletGroup && !ev.isRest && ev.duration === '8') {
            const beatSlot = Math.floor(ev.beatStart + 1e-6);
            const run = [staveNotes[k]];
            let m = k + 1;
            while (
              m < barEvents.length &&
              !barEvents[m].tupletGroup &&
              !barEvents[m].isRest &&
              barEvents[m].duration === '8' &&
              Math.floor(barEvents[m].beatStart + 1e-6) === beatSlot
            ) {
              run.push(staveNotes[m]);
              m++;
            }
            if (run.length >= 2) {
              barBeams[barIdx].push(new VF.Beam(run));
            }
            k = m;
          } else {
            k++;
          }
        }

        // 3. Create strict 4/4 Voice & Format
        const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setStrict(true);
        voice.addTickables(staveNotes);
        voices.push(voice);

        const formatWidth = Math.max(220, stave.getNoteEndX() - stave.getNoteStartX() - 26);
        new VF.Formatter().joinVoices([voice]).format([voice], formatWidth);

        voice.draw(context, stave);
        barBeams[barIdx].forEach((beam) => beam.setContext(context).draw());
        barTuplets[barIdx].forEach((tuplet) => tuplet.setContext(context).draw());
      });

      // 4. Draw ties (including across the barline)
      question.allEvents.forEach((ev) => {
        if (ev.tieToNext && noteMap[ev.globalIndex] && noteMap[ev.globalIndex + 1]) {
          const tie = new VF.StaveTie({
            first_note: noteMap[ev.globalIndex],
            last_note: noteMap[ev.globalIndex + 1],
            first_indices: [0],
            last_indices: [0],
          });
          tie.setContext(context).draw();
        }
      });

      // 5. Make SVG responsive with explicit viewBox
      const svgEl = els.vexflowOutput.querySelector('svg');
      if (!svgEl) return;
      svgEl.setAttribute('viewBox', '0 0 ' + SVG_W + ' ' + SVG_H);
      svgEl.removeAttribute('width');
      svgEl.removeAttribute('height');

      // 6. Build exact Beat-to-X anchor map for smooth playhead & extra-hit markers
      const anchors = [];
      anchors.push({ beat: 0, x: stave1.getNoteStartX() + 8 });

      question.bars[0].forEach((ev) => {
        const x = noteMap[ev.globalIndex].getAbsoluteX() + 5;
        if (ev.beatStart > 0.001) {
          anchors.push({ beat: ev.beatStart, x: x });
        } else {
          anchors[0].x = x;
        }
      });

      anchors.push({ beat: 4, x: 430 });

      question.bars[1].forEach((ev) => {
        const x = noteMap[ev.globalIndex].getAbsoluteX() + 5;
        if (ev.beatStart > 4.001) {
          anchors.push({ beat: ev.beatStart, x: x });
        } else {
          anchors.push({ beat: 4.02, x: x });
        }
      });

      anchors.push({ beat: 8, x: stave2.getX() + stave2.getWidth() - 12 });

      // Ensure strictly monotonic X & beat
      anchors.sort((a, b) => a.beat - b.beat);
      for (let a = 1; a < anchors.length; a++) {
        if (anchors[a].x < anchors[a - 1].x) {
          anchors[a].x = anchors[a - 1].x + 1;
        }
      }

      // 7. Render post-attempt per-note badges & extra-hit markers inside SVG
      if (evaluationResult) {
        const overlayGroup = createSvgEl('g', { class: 'vf-feedback-overlay' });

        question.allEvents.forEach((ev) => {
          if (!ev.isOnset) return;
          const outcome = evaluationResult.onsetOutcomes[ev.onsetIndex];
          if (!outcome) return;

          const x = noteMap[ev.globalIndex].getAbsoluteX() + 5;
          const color = statusColors[outcome.status] || '#475569';
          let shortText = '✓';
          if (state.showTimingMs) {
            if (outcome.status === 'on_time') {
              shortText = (outcome.deltaMs >= 0 ? '+' : '') + outcome.deltaMs + 'ms';
            } else if (outcome.status === 'early') {
              shortText = outcome.deltaMs + 'ms';
            } else if (outcome.status === 'late') {
              shortText = '+' + outcome.deltaMs + 'ms';
            } else if (outcome.status === 'missed') {
              shortText = 'Miss';
            }
          } else {
            if (outcome.status === 'on_time') {
              shortText = '✓';
            } else if (outcome.status === 'early') {
              shortText = 'Early';
            } else if (outcome.status === 'late') {
              shortText = 'Late';
            } else if (outcome.status === 'missed') {
              shortText = 'Miss';
            }
          }

          // Distinct shape per outcome so feedback never relies on color alone
          if (outcome.status === 'on_time') {
            overlayGroup.appendChild(
              createSvgEl('circle', {
                cx: x,
                cy: 142,
                r: 4,
                fill: color,
              })
            );
          } else if (outcome.status === 'early') {
            overlayGroup.appendChild(
              createSvgEl('polygon', {
                points: (x - 5) + ',142 ' + (x + 3) + ',137.5 ' + (x + 3) + ',146.5',
                fill: color,
              })
            );
          } else if (outcome.status === 'late') {
            overlayGroup.appendChild(
              createSvgEl('polygon', {
                points: (x + 5) + ',142 ' + (x - 3) + ',137.5 ' + (x - 3) + ',146.5',
                fill: color,
              })
            );
          } else {
            overlayGroup.appendChild(
              createSvgEl('line', {
                x1: x - 3.6,
                y1: 138.4,
                x2: x + 3.6,
                y2: 145.6,
                stroke: color,
                'stroke-width': '2.2',
                'stroke-linecap': 'round',
              })
            );
            overlayGroup.appendChild(
              createSvgEl('line', {
                x1: x + 3.6,
                y1: 138.4,
                x2: x - 3.6,
                y2: 145.6,
                stroke: color,
                'stroke-width': '2.2',
                'stroke-linecap': 'round',
              })
            );
          }

          const label = createSvgEl('text', {
            x: x,
            y: 158,
            'text-anchor': 'middle',
            'font-size': '10',
            'font-weight': '700',
            'font-family': 'ui-monospace, SFMono-Regular, monospace',
            fill: color,
          });
          label.textContent = shortText;

          overlayGroup.appendChild(label);
        });

        // Flag any Extra hits with a distinct diamond marker at their beat X position
        evaluationResult.extraHits.forEach((hit) => {
          const x = beatToX(anchors, hit.beat);
          const g = createSvgEl('g', {});
          const diamond = createSvgEl('polygon', {
            points: x + ',20.5 ' + (x + 4.8) + ',25.5 ' + x + ',30.5 ' + (x - 4.8) + ',25.5',
            fill: statusColors.extra,
          });
          const lbl = createSvgEl('text', {
            x: x,
            y: 15,
            'text-anchor': 'middle',
            'font-size': '9.5',
            'font-weight': '700',
            fill: statusColors.extra,
          });
          lbl.textContent = hit.reason === 'tied_note' ? 'Tie' : hit.reason === 'rest' ? 'Rest' : 'Extra';
          g.appendChild(diamond);
          g.appendChild(lbl);
          overlayGroup.appendChild(g);
        });

        svgEl.appendChild(overlayGroup);
      }

      // 8. Append SVG Playhead (initially hidden)
      const playheadEl = createSvgEl('line', {
        id: 'svg-playhead',
        x1: anchors[0].x,
        y1: 20,
        x2: anchors[0].x,
        y2: 145,
        stroke: '#4f46e5',
        'stroke-width': '2.6',
        'stroke-linecap': 'round',
        opacity: '0.88',
        style: 'display: none;',
      });
      svgEl.appendChild(playheadEl);

      state.notationRender = {
        svgEl: svgEl,
        playheadEl: playheadEl,
        anchors: anchors,
      };
    } catch (err) {
      els.vexflowError.textContent = 'Notation rendering error: ' + err.message;
      els.vexflowError.classList.remove('hidden');
    }
  }

  function updatePlayheadBeat(beat) {
    if (!state.notationRender || !state.notationRender.playheadEl) return;
    const x = beatToX(state.notationRender.anchors, beat);
    const ph = state.notationRender.playheadEl;
    ph.style.display = 'inline';
    ph.setAttribute('x1', x.toFixed(1));
    ph.setAttribute('x2', x.toFixed(1));
  }

  function hidePlayhead() {
    if (state.notationRender && state.notationRender.playheadEl) {
      state.notationRender.playheadEl.style.display = 'none';
    }
  }

  // =========================================================================
  // 6. Web Audio Engine, Mic Onset Detector & Echo Guard
  // =========================================================================
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let analyser = null;
  let timeDomainBuf = null;

  let detectorTimerId = null;
  let activeRafId = null;
  let activeTimeouts = [];
  let activeSoundNodes = [];

  // Mic detection state
  let prevPeak = 0;
  let armed = true;
  let lastOnsetWallMs = -1000;
  let lastPreviewEndedWallMs = 0;
  let clapFlashTimer = null;
  let testClapFlashTimer = null;

  // Active recording / calibration capture window
  let captureSession = null;

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      return audioCtx.resume().then(() => audioCtx);
    }
    return Promise.resolve(audioCtx);
  }

  function scheduleMetronomeClick(ctx, timeSec, isAccent) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1200 : 860, timeSec);

    gain.gain.setValueAtTime(0.0001, timeSec);
    gain.gain.linearRampToValueAtTime(isAccent ? 0.42 : 0.26, timeSec + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, timeSec + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(timeSec);
    osc.stop(timeSec + 0.065);
    activeSoundNodes.push(osc);
  }

  function schedulePreviewTone(ctx, timeSec, durationSec) {
    // Soft, warm felt-piano / vibraphone tone sustained for the note's written duration
    const holdSec = Math.max(0.1, durationSec * 0.88);
    const releaseSec = 0.055;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(392.0, timeSec); // G4 warm fundamental
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(784.0, timeSec); // G5 gentle felt-mallet harmonic

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.0001, timeSec);
    harmonicGain.gain.linearRampToValueAtTime(0.22, timeSec + 0.008);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0001, timeSec + 0.095);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, timeSec);
    filter.Q.setValueAtTime(0.5, timeSec);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, timeSec);
    env.gain.linearRampToValueAtTime(0.13, timeSec + 0.012);
    env.gain.exponentialRampToValueAtTime(0.032, timeSec + holdSec);
    env.gain.exponentialRampToValueAtTime(0.0001, timeSec + holdSec + releaseSec);

    osc1.connect(filter);
    osc2.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);

    osc1.start(timeSec);
    osc2.start(timeSec);
    osc1.stop(timeSec + holdSec + releaseSec + 0.02);
    osc2.stop(timeSec + 0.11);
    activeSoundNodes.push(osc1, osc2);
  }

  function clearScheduledTimersAndAudio() {
    if (activeRafId !== null) {
      cancelAnimationFrame(activeRafId);
      activeRafId = null;
    }
    activeTimeouts.forEach((id) => clearTimeout(id));
    activeTimeouts = [];

    activeSoundNodes.forEach((node) => {
      try {
        node.stop(0);
      } catch (_) {
        // Ignore already-stopped nodes
      }
      try {
        node.disconnect();
      } catch (_) {
        // Ignore
      }
    });
    activeSoundNodes = [];

    if (state.mode === 'previewing') {
      lastPreviewEndedWallMs = performance.now();
    }
    captureSession = null;
  }

  function setActiveBeatUI(beatIndex) {
    els.beatCells.forEach((cell) => {
      const idx = Number(cell.dataset.beat);
      cell.classList.toggle('is-active', idx === beatIndex);
    });
  }

  function setLeadInUI(leadIndex) {
    els.leadinNums.forEach((el) => {
      const idx = Number(el.dataset.leadin);
      el.classList.toggle('is-active', idx === leadIndex);
    });
  }

  function resetVisualTrackers() {
    setLeadInUI(-1);
    setActiveBeatUI(-1);
    els.progressRailFill.style.width = '0%';
    hidePlayhead();
    els.liveClapIndicator.classList.remove('is-listening', 'flashing');
  }

  function flashNeutralLiveClap() {
    els.liveClapIndicator.classList.add('flashing');
    if (clapFlashTimer) clearTimeout(clapFlashTimer);
    clapFlashTimer = setTimeout(() => {
      els.liveClapIndicator.classList.remove('flashing');
    }, 150);
  }

  function flashTestClap() {
    state.testClapCount += 1;
    els.testClapCounter.textContent = String(state.testClapCount);
    els.testClapPill.classList.add('is-flashing');
    if (testClapFlashTimer) clearTimeout(testClapFlashTimer);
    testClapFlashTimer = setTimeout(() => {
      els.testClapPill.classList.remove('is-flashing');
    }, 170);
  }

  function startMicPolling() {
    if (detectorTimerId !== null || !analyser) return;
    detectorTimerId = setInterval(() => {
      if (!analyser || !timeDomainBuf) return;
      analyser.getFloatTimeDomainData(timeDomainBuf);

      let peak = 0;
      for (let i = 0; i < timeDomainBuf.length; i++) {
        const a = Math.abs(timeDomainBuf[i]);
        if (a > peak) peak = a;
      }

      // Update Setup meter if visible
      if (state.view === 'setup') {
        const pct = Math.min(100, Math.round(peak * 100));
        els.micMeterFill.style.width = pct + '%';
        els.micLevelPct.textContent = pct + '%';
      }

      const nowWall = performance.now();
      const threshold = state.threshold;

      if (peak < threshold * 0.75) {
        armed = true;
      }

      const crossed = peak >= threshold;
      const retriggered = armed || peak - prevPeak > 0.08;
      if (crossed && retriggered && nowWall - lastOnsetWallMs >= COOLDOWN_MS) {
        lastOnsetWallMs = nowWall;
        armed = false;

        if (state.view === 'setup' && state.testingMic && !state.calibrating) {
          flashTestClap();
        }

        if (captureSession && audioCtx) {
          const audioNow = audioCtx.currentTime;
          if (audioNow >= captureSession.listenStartSec && audioNow <= captureSession.listenEndSec) {
            const relMs = (audioNow - captureSession.refStartSec) * 1000;
            captureSession.detectedMs.push(relMs);
            if (captureSession.onHit) {
              captureSession.onHit(relMs);
            }
          }
        }
      }

      prevPeak = peak;
    }, 8);
  }

  async function enableMicrophone() {
    els.micErrorMsg.classList.add('hidden');
    els.enableMicBtn.disabled = true;
    els.enableMicBtn.textContent = 'Requesting Mic...';

    try {
      const ctx = await ensureAudioContext();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone API (getUserMedia) is unavailable in this browser context.');
      }

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (micStream) {
        micStream.getTracks().forEach((t) => t.stop());
      }

      micStream = stream;
      micSource = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0;
      timeDomainBuf = new Float32Array(analyser.fftSize);
      micSource.connect(analyser);

      state.micReady = true;
      startMicPolling();
      updateAudioStatusUI();
    } catch (err) {
      state.micReady = false;
      els.micErrorMsg.textContent =
        'Could not access microphone: ' + (err && err.message ? err.message : 'Permission denied.');
      els.micErrorMsg.classList.remove('hidden');
      updateAudioStatusUI();
    } finally {
      els.enableMicBtn.disabled = false;
      els.enableMicBtn.textContent = state.micReady ? 'Microphone Enabled' : 'Enable Microphone';
    }
  }

  // =========================================================================
  // 7. Calibration Flow (4-Beat Lead-In + 4 Clap Beats)
  // =========================================================================
  function setCalLeadInUI(leadIndex) {
    els.calLeadinNums.forEach((el) => {
      const idx = Number(el.dataset.calLeadin);
      el.classList.toggle('is-active', idx === leadIndex);
    });
  }

  async function runCalibration() {
    if (!state.micReady || state.calibrating) return;

    const ctx = await ensureAudioContext();
    state.calibrating = true;
    state.mode = 'calibrating';
    updateTransportButtons();
    els.calibrateBtn.disabled = true;
    els.calOffsetsList.innerHTML = '';
    els.calStatusText.textContent = 'Lead-in — listen to the tempo (do not clap yet)...';
    setCalLeadInUI(-1);
    els.calBeats.forEach((b) => b.classList.remove('is-active', 'is-hit'));

    const beatSec = 60 / state.bpm;
    const leadT0 = ctx.currentTime + 0.35;
    const clapT0 = leadT0 + 4 * beatSec;
    const leadTimesSec = [0, 1, 2, 3].map((i) => leadT0 + i * beatSec);
    const beatTimesSec = [0, 1, 2, 3].map((i) => clapT0 + i * beatSec);

    leadTimesSec.forEach((t, i) => {
      scheduleMetronomeClick(ctx, t, i === 0);
    });
    beatTimesSec.forEach((t, i) => {
      scheduleMetronomeClick(ctx, t, i === 0);
    });

    // Echo guard after Lead-In Click 4 so click ring-out doesn't trigger Beat 1,
    // while opening early enough to capture slightly early claps on Beat 1.
    const leadClick4 = leadTimesSec[3];
    const echoGuardSec = Math.min(0.42, Math.max(0.3, beatSec - 0.16));
    const listenStart = Math.min(clapT0 - 0.14, leadClick4 + echoGuardSec);

    captureSession = {
      refStartSec: clapT0,
      listenStartSec: listenStart,
      listenEndSec: clapT0 + 3 * beatSec + 0.35,
      detectedMs: [],
      onHit: () => {
        flashTestClap();
      },
    };

    const updateCalVisuals = () => {
      if (!state.calibrating) return;
      const now = ctx.currentTime;

      if (now < clapT0 - 0.03) {
        let leadIdx = -1;
        for (let i = 0; i < 4; i++) {
          if (now >= leadTimesSec[i] - 0.03 && now < leadTimesSec[i] + Math.min(0.24, beatSec * 0.5)) {
            leadIdx = i;
          }
        }
        setCalLeadInUI(leadIdx);
        els.calBeats.forEach((el) => el.classList.remove('is-active'));
        els.calStatusText.textContent = 'Lead-in — listen to the tempo (do not clap yet)...';
      } else {
        setCalLeadInUI(-1);
        let activeIdx = -1;
        for (let i = 0; i < 4; i++) {
          if (now >= beatTimesSec[i] - 0.03 && now < beatTimesSec[i] + Math.min(0.24, beatSec * 0.5)) {
            activeIdx = i;
          }
        }
        els.calBeats.forEach((el, idx) => el.classList.toggle('is-active', idx === activeIdx));
        els.calStatusText.textContent = 'Now clap on beats 1, 2, 3, 4!';
      }

      if (now <= captureSession.listenEndSec + 0.05) {
        activeRafId = requestAnimationFrame(updateCalVisuals);
      }
    };
    activeRafId = requestAnimationFrame(updateCalVisuals);

    const endWaitMs = (captureSession.listenEndSec - ctx.currentTime) * 1000 + 80;
    const doneTimeout = setTimeout(() => {
      const hits = captureSession ? captureSession.detectedMs.slice() : [];
      clearScheduledTimersAndAudio();
      state.calibrating = false;
      state.mode = 'idle';
      updateTransportButtons();
      els.calibrateBtn.disabled = !state.micReady;
      setCalLeadInUI(-1);
      els.calBeats.forEach((el) => el.classList.remove('is-active'));

      const beatMs = beatSec * 1000;
      const expectedCalMs = [0, 1, 2, 3].map((i) => i * beatMs);
      const offsets = [];
      const usedHits = new Set();

      expectedCalMs.forEach((exp, beatIdx) => {
        let bestIdx = -1;
        let bestAbs = Infinity;
        let bestDiff = 0;
        hits.forEach((h, hi) => {
          if (usedHits.has(hi)) return;
          const diff = h - exp;
          if (diff >= -250 && diff <= 300 && Math.abs(diff) < bestAbs) {
            bestAbs = Math.abs(diff);
            bestIdx = hi;
            bestDiff = diff;
          }
        });
        if (bestIdx !== -1) {
          usedHits.add(bestIdx);
          offsets.push({ beat: beatIdx + 1, diff: Math.round(bestDiff) });
          els.calBeats[beatIdx].classList.add('is-hit');
        }
      });

      if (offsets.length === 0) {
        els.calStatusText.textContent =
          'No claps were detected near the 4 beats. Try lowering the sensitivity threshold or clapping closer to the mic.';
        return;
      }

      const avg = Math.round(offsets.reduce((acc, o) => acc + o.diff, 0) / offsets.length);
      const clampedAvg = clampNum(avg, -150, 250);
      setLatencyOffset(clampedAvg);

      els.calStatusText.textContent =
        'Calibrated from ' +
        offsets.length +
        '/4 claps. Average offset: ' +
        (clampedAvg >= 0 ? '+' : '') +
        clampedAvg +
        ' ms.';

      offsets.forEach((o) => {
        const chip = document.createElement('span');
        chip.className = 'cal-offset-chip';
        chip.textContent = 'Beat ' + o.beat + ': ' + (o.diff >= 0 ? '+' : '') + o.diff + ' ms';
        els.calOffsetsList.appendChild(chip);
      });
    }, Math.max(200, endWaitMs));

    activeTimeouts.push(doneTimeout);
  }

  // =========================================================================
  // 8. Quiz Preview & Recording Flow (with Echo / Feedback Protection)
  // =========================================================================
  function stopActiveTransport() {
    clearScheduledTimersAndAudio();
    state.calibrating = false;
    state.mode = 'idle';
    setCalLeadInUI(-1);
    els.calBeats.forEach((el) => el.classList.remove('is-active'));
    els.calibrateBtn.disabled = !state.micReady;
    resetVisualTrackers();
    updateTransportButtons();
    els.phaseStatusText.textContent = 'Ready — Press "Hear Correct Rhythm" or "Start Recording"';
  }

  async function startPreview() {
    if (state.mode === 'recording' || state.mode === 'calibrating') return;
    if (state.mode === 'previewing') {
      stopActiveTransport();
      return;
    }

    const ctx = await ensureAudioContext();
    const question = QUESTIONS[state.currentQuestionIdx];
    const beatSec = 60 / state.bpm;
    const t0 = ctx.currentTime + 0.12;
    const leadInEnd = t0 + 4 * beatSec;
    const recordEnd = leadInEnd + 8 * beatSec;

    state.mode = 'previewing';
    updateTransportButtons();
    els.phaseStatusText.textContent = 'Playing 1-bar lead-in, then the correct 2-bar rhythm...';

    // 1-bar lead-in clicks
    for (let i = 0; i < 4; i++) {
      scheduleMetronomeClick(ctx, t0 + i * beatSec, i === 0);
    }

    // Soft tone for each expected note (rhythm only, no background beat click)
    const notes = question.expectedNotes && question.expectedNotes.length
      ? question.expectedNotes
      : question.expectedOnsets.map((b) => ({ beat: b, durationBeats: 0.5 }));

    notes.forEach((n) => {
      schedulePreviewTone(ctx, leadInEnd + n.beat * beatSec, n.durationBeats * beatSec);
    });

    const tick = () => {
      if (state.mode !== 'previewing') return;
      const now = ctx.currentTime;
      if (now < leadInEnd) {
        const leadBeat = Math.floor((now - t0) / beatSec);
        setLeadInUI(leadBeat >= 0 && leadBeat < 4 ? leadBeat : -1);
        setActiveBeatUI(-1);
        els.progressRailFill.style.width = '0%';
      } else if (now <= recordEnd) {
        setLeadInUI(-1);
        const elapsedBeats = (now - leadInEnd) / beatSec;
        const clampedBeats = Math.min(8, Math.max(0, elapsedBeats));
        setActiveBeatUI(Math.min(7, Math.floor(clampedBeats)));
        els.progressRailFill.style.width = (clampedBeats / 8) * 100 + '%';
        updatePlayheadBeat(clampedBeats);
      } else {
        stopActiveTransport();
        return;
      }
      activeRafId = requestAnimationFrame(tick);
    };
    activeRafId = requestAnimationFrame(tick);
  }

  async function startRecording() {
    if (state.mode === 'recording') {
      stopActiveTransport();
      return;
    }

    const useSpacebar = state.inputMode === 'spacebar';
    if (!useSpacebar && !state.micReady) {
      els.quizMicWarning.classList.remove('hidden');
      return;
    }

    // Echo protection: if preview was just playing, stop it and wait 400 ms before starting lead-in
    const wasPreviewing = state.mode === 'previewing';
    if (wasPreviewing) {
      clearScheduledTimersAndAudio();
    }
    const sincePreviewMs = performance.now() - lastPreviewEndedWallMs;
    const extraSpeakerWaitSec = wasPreviewing || sincePreviewMs < 400 ? 0.4 : 0.12;

    const ctx = await ensureAudioContext();
    const question = QUESTIONS[state.currentQuestionIdx];
    const beatSec = 60 / state.bpm;
    const t0 = ctx.currentTime + extraSpeakerWaitSec;
    const click4Time = t0 + 3 * beatSec;
    const recordStart = t0 + 4 * beatSec;
    const recordEnd = recordStart + 8 * beatSec;

    // In Mic mode, 300–420 ms echo buffer after Click 4; in Spacebar mode, open 180 ms before Beat 1
    const echoGuardSec = Math.min(0.42, Math.max(0.3, beatSec - 0.16));
    const listenStart = useSpacebar
      ? recordStart - 0.18
      : Math.min(recordStart - 0.14, click4Time + echoGuardSec);
    const listenEnd = recordEnd + 0.22;

    state.mode = 'recording';
    resetVisualTrackers();
    updateTransportButtons();
    els.phaseStatusText.textContent = useSpacebar
      ? '1-bar lead-in (listen—do not tap yet)...'
      : '1-bar lead-in (listen—do not clap yet)...';

    // Play ONLY the 4 lead-in clicks; ZERO clicks during the 2-bar recording window
    for (let i = 0; i < 4; i++) {
      scheduleMetronomeClick(ctx, t0 + i * beatSec, i === 0);
    }

    captureSession = {
      refStartSec: recordStart,
      listenStartSec: listenStart,
      listenEndSec: listenEnd,
      detectedMs: [],
      onHit: () => {
        flashNeutralLiveClap();
      },
    };

    const tick = () => {
      if (state.mode !== 'recording') return;
      const now = ctx.currentTime;

      if (now >= listenStart) {
        els.liveClapIndicator.classList.add('is-listening');
      }

      if (now < recordStart) {
        const leadBeat = Math.floor((now - t0) / beatSec);
        setLeadInUI(leadBeat >= 0 && leadBeat < 4 ? leadBeat : -1);
        setActiveBeatUI(-1);
        els.progressRailFill.style.width = '0%';
      } else if (now <= recordEnd) {
        setLeadInUI(-1);
        els.phaseStatusText.textContent = useSpacebar
          ? 'Recording (2 bars, silent playhead) — Tap Spacebar for each note!'
          : 'Recording (2 bars, silent playhead) — Clap the rhythm!';
        const elapsedBeats = (now - recordStart) / beatSec;
        const clampedBeats = Math.min(8, Math.max(0, elapsedBeats));
        setActiveBeatUI(Math.min(7, Math.floor(clampedBeats)));
        els.progressRailFill.style.width = (clampedBeats / 8) * 100 + '%';
        updatePlayheadBeat(clampedBeats);
      } else {
        setActiveBeatUI(-1);
        els.progressRailFill.style.width = '100%';
        els.phaseStatusText.textContent = 'Finishing capture...';
      }

      if (now <= listenEnd + 0.04) {
        activeRafId = requestAnimationFrame(tick);
      }
    };
    activeRafId = requestAnimationFrame(tick);

    const finishDelayMs = (listenEnd - ctx.currentTime) * 1000 + 60;
    const finishTimer = setTimeout(() => {
      if (state.mode !== 'recording') return;
      const capturedMs = captureSession ? captureSession.detectedMs.slice() : [];
      clearScheduledTimersAndAudio();
      state.mode = 'idle';
      resetVisualTrackers();
      updateTransportButtons();

      const effectiveLatencyMs = useSpacebar ? 0 : state.latencyOffsetMs;
      const evaluation = evaluateAttempt(question, capturedMs, state.bpm, effectiveLatencyMs);
      evaluation.inputMode = useSpacebar ? 'spacebar' : 'mic';
      state.latestResults[question.id] = evaluation;
      if (isBetterResult(evaluation, state.bestResults[question.id])) {
        state.bestResults[question.id] = evaluation;
      }

      renderQuestionNotation(question, evaluation);
      renderResultPanel(evaluation);
      renderQuestionStepper();
      els.phaseStatusText.textContent = 'Attempt graded! Review feedback below or retry anytime.';
    }, Math.max(300, finishDelayMs));

    activeTimeouts.push(finishTimer);
  }

  // =========================================================================
  // 9. UI Rendering & View Switching
  // =========================================================================
  function switchView(targetView) {
    stopActiveTransport();
    state.view = targetView;
    els.setupView.classList.toggle('hidden', targetView !== 'setup');
    els.quizView.classList.toggle('hidden', targetView !== 'quiz');
    els.summaryView.classList.toggle('hidden', targetView !== 'summary');

    if (targetView === 'quiz') {
      renderCurrentQuestion();
    } else if (targetView === 'summary') {
      renderSummaryView();
    }
  }

  function updateAudioStatusUI() {
    const isSpacebar = state.inputMode === 'spacebar';
    const ready = isSpacebar || state.micReady;

    els.audioStatusPill.classList.toggle('status-pill--ready', ready);
    els.audioStatusPill.classList.toggle('status-pill--unready', !ready);

    const offsetSign = state.latencyOffsetMs >= 0 ? '+' : '';
    if (isSpacebar) {
      els.audioStatusText.textContent = 'Spacebar Mode';
    } else if (state.micReady) {
      els.audioStatusText.textContent = 'Mic Ready · ' + offsetSign + state.latencyOffsetMs + ' ms';
    } else {
      els.audioStatusText.textContent = 'Mic Not Set';
    }

    if (state.micReady) {
      els.micBadge.textContent = 'Connected';
      els.micBadge.className = 'badge badge--ready';
    } else {
      els.micBadge.textContent = 'Not Connected';
      els.micBadge.className = 'badge badge--neutral';
    }

    els.testMicBtn.disabled = !state.micReady;
    els.calibrateBtn.disabled = !state.micReady || state.calibrating;
    els.quizMicWarning.classList.toggle('hidden', isSpacebar || state.micReady);
    els.calBadgeMs.textContent = (state.latencyOffsetMs >= 0 ? '+' : '') + state.latencyOffsetMs;
  }

  function setInputMode(mode) {
    if (state.mode === 'recording' || state.mode === 'calibrating') return;
    state.inputMode = mode === 'spacebar' ? 'spacebar' : 'mic';
    const isSpacebar = state.inputMode === 'spacebar';

    els.inputModeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.inputMode === state.inputMode);
    });

    if (els.liveClapLabel) {
      els.liveClapLabel.textContent = isSpacebar ? 'Tap Detected' : 'Clap Detected';
    }
    if (els.statExtraLabel) {
      els.statExtraLabel.textContent = isSpacebar ? 'Extra Taps' : 'Extra Claps';
    }
    if (els.setupInputModeDesc) {
      els.setupInputModeDesc.textContent = isSpacebar
        ? 'Quiet mode: tap Spacebar on each note (no microphone needed).'
        : 'Use your microphone to clap, or switch to Spacebar Tap for quiet classrooms.';
    }
    if (els.shortcutHint) {
      els.shortcutHint.textContent = isSpacebar
        ? 'Shortcuts: Enter Start/Stop · Space Tap Rhythm · P Hear Rhythm · R Retry · ← / → Prev / Next'
        : 'Shortcuts: Space Start/Stop · P Hear Rhythm · R Retry · ← / → Prev / Next';
    }

    saveSettings();
    updateAudioStatusUI();

    if (state.view === 'quiz') {
      const q = QUESTIONS[state.currentQuestionIdx];
      const latest = state.latestResults[q.id] || null;
      if (latest) {
        renderResultPanel(latest);
      }
    }
  }

  function setColorblindMode(enabled) {
    state.colorblindMode = Boolean(enabled);
    document.body.classList.toggle('theme-colorblind', state.colorblindMode);
    if (els.colorblindToggleBtn) {
      els.colorblindToggleBtn.classList.toggle('is-active', state.colorblindMode);
      els.colorblindToggleBtn.setAttribute('aria-pressed', String(state.colorblindMode));
    }
    if (els.colorblindToggleText) {
      els.colorblindToggleText.textContent = state.colorblindMode ? 'Color-Blind: On' : 'Color-Blind: Off';
    }
    saveSettings();

    if (state.view === 'quiz') {
      const q = QUESTIONS[state.currentQuestionIdx];
      const latest = state.latestResults[q.id] || null;
      renderQuestionNotation(q, latest);
      if (latest) {
        renderResultPanel(latest);
      }
    }
  }

  function setThreshold(val) {
    state.threshold = clampNum(val, 0.05, 0.8);
    const pct = Math.round(state.threshold * 100);
    els.thresholdSlider.value = state.threshold.toFixed(2);
    els.thresholdValueLabel.textContent = pct + '%';
    els.micThresholdMarker.style.left = Math.min(100, pct) + '%';
    saveSettings();
  }

  function setLatencyOffset(ms) {
    state.latencyOffsetMs = Math.round(clampNum(ms, -150, 250));
    els.latencySlider.value = String(state.latencyOffsetMs);
    els.latencyInput.value = String(state.latencyOffsetMs);
    saveSettings();
    updateAudioStatusUI();
  }

  function setBpm(bpm) {
    state.bpm = Math.round(clampNum(bpm, 60, 130));
    els.bpmInput.value = String(state.bpm);
    els.calBpmLabel.textContent = String(state.bpm);
    els.notationSpecLabel.textContent = '4/4 Time · 2 Bars · ' + state.bpm + ' BPM';
    saveSettings();
  }

  function updateTransportButtons() {
    const busyRecording = state.mode === 'recording';
    const busyPreview = state.mode === 'previewing';
    const busyCalibrating = state.mode === 'calibrating';

    // Echo protection: strictly disable "Hear Correct Rhythm" during recording/calibration
    els.previewBtn.disabled = busyRecording || busyCalibrating;
    els.previewBtn.textContent = busyPreview ? 'Stop Preview' : 'Hear Correct Rhythm';

    els.recordBtn.textContent = busyRecording ? 'Stop Recording' : 'Start Recording';
    els.recordBtn.classList.toggle('is-recording', busyRecording);

    els.bpmDownBtn.disabled = busyRecording || busyPreview || busyCalibrating;
    els.bpmUpBtn.disabled = busyRecording || busyPreview || busyCalibrating;
    els.bpmInput.disabled = busyRecording || busyPreview || busyCalibrating;
    els.inputModeBtns.forEach((btn) => {
      btn.disabled = busyRecording || busyCalibrating;
    });
  }

  function renderQuestionStepper() {
    els.questionNav.innerHTML = '';
    QUESTIONS.forEach((q, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'q-step-btn';
      btn.textContent = String(q.id);
      btn.title = 'Q' + q.id + ': ' + q.title;

      if (idx === state.currentQuestionIdx) {
        btn.classList.add('is-current');
      }

      const res = state.bestResults[q.id];
      if (res) {
        if (res.failedExtraClaps || res.scorePercent < 50) {
          btn.classList.add('is-failed');
        } else if (res.scorePercent >= 80) {
          btn.classList.add('is-passed');
        } else {
          btn.classList.add('is-partial');
        }
      }

      btn.addEventListener('click', () => {
        stopActiveTransport();
        state.currentQuestionIdx = idx;
        renderCurrentQuestion();
      });

      els.questionNav.appendChild(btn);
    });
  }

  function renderResultPanel(evaluation) {
    if (!evaluation) {
      els.resultPanel.classList.add('hidden');
      return;
    }

    els.resultPanel.classList.remove('hidden');
    if (els.showTimingToggle) {
      els.showTimingToggle.checked = state.showTimingMs;
    }

    const isSpacebar = (evaluation.inputMode || state.inputMode) === 'spacebar';
    const hitWord = isSpacebar ? 'tap' : 'clap';
    const hitWordCap = isSpacebar ? 'Tap' : 'Clap';

    let badgeText = '';
    let badgeClass = 'result-badge ';
    let noteText = '';

    if (evaluation.failedExtraClaps) {
      badgeText = 'Failed (Extra ' + hitWordCap + 's) — 0%';
      badgeClass += 'result-badge--failed';

      const reasons = new Set(evaluation.extraHits.map((h) => h.reason));
      const tips = [];
      if (reasons.has('tied_note')) {
        tips.push('Hold through tied notes without ' + (isSpacebar ? 'tapping' : 'clapping') + ' again.');
      }
      if (reasons.has('rest')) {
        tips.push('Stay silent during rests.');
      }
      if (tips.length === 0) {
        tips.push('Avoid extra hits between written notes.');
      }
      noteText =
        'Detected ' +
        evaluation.extraCount +
        ' extra ' +
        hitWord +
        (evaluation.extraCount > 1 ? 's' : '') +
        '. ' +
        tips.join(' ');
    } else if (evaluation.overallStatus === 'perfect') {
      badgeText = '100% — Perfect!';
      badgeClass += 'result-badge--perfect';
      noteText = state.showTimingMs
        ? 'Every expected onset landed within ±120 ms.'
        : 'Every note landed right on time!';
    } else if (evaluation.overallStatus === 'passed') {
      badgeText = evaluation.scorePercent + '% — Passed';
      badgeClass += 'result-badge--passed';
      noteText = 'Solid timing! Check any early/late beats below to tighten to 100%.';
    } else {
      badgeText = evaluation.scorePercent + '% — Keep Practicing';
      badgeClass += 'result-badge--partial';
      noteText = 'Use "Hear Correct Rhythm" to lock in the subdivisions, then retry.';
    }

    els.resultStatusBadge.className = badgeClass;
    els.resultStatusBadge.textContent = badgeText;

    const best = state.bestResults[evaluation.questionId];
    if (best && best.scorePercent > evaluation.scorePercent) {
      els.resultBestBadge.textContent = 'Best this session: ' + best.scorePercent + '%';
      els.resultBestBadge.classList.remove('hidden');
    } else {
      els.resultBestBadge.classList.add('hidden');
    }

    if (els.resultTempoBadge) {
      if (evaluation.tempoTrend === 'rushing' && Number.isFinite(evaluation.rawEstimatedBpm)) {
        const prefix = evaluation.driftPercent <= 6 ? 'Slightly rushing' : 'Rushing';
        els.resultTempoBadge.textContent =
          'Tempo: ' + prefix + ' (~' + evaluation.rawEstimatedBpm + ' vs ' + evaluation.bpm + ' BPM)';
        els.resultTempoBadge.classList.remove('hidden');
      } else if (evaluation.tempoTrend === 'dragging' && Number.isFinite(evaluation.rawEstimatedBpm)) {
        const prefix = evaluation.driftPercent >= -6 ? 'Slightly dragging' : 'Dragging';
        els.resultTempoBadge.textContent =
          'Tempo: ' + prefix + ' (~' + evaluation.rawEstimatedBpm + ' vs ' + evaluation.bpm + ' BPM)';
        els.resultTempoBadge.classList.remove('hidden');
      } else {
        els.resultTempoBadge.classList.add('hidden');
      }
    }

    if (!evaluation.failedExtraClaps && (evaluation.tempoTrend === 'rushing' || evaluation.tempoTrend === 'dragging')) {
      const dirWord = evaluation.tempoTrend === 'rushing' ? 'rushing ahead of' : 'dragging behind';
      if (evaluation.scorePercent >= 80) {
        noteText =
          noteText +
          ' Your rhythm spacing was solid—watch the playhead to avoid ' +
          dirWord +
          ' ' +
          evaluation.bpm +
          ' BPM.';
      }
    }

    els.resultSummaryNote.textContent = noteText;

    els.statOntime.textContent = String(evaluation.onTimeCount);
    els.statOff.textContent = String(evaluation.earlyLateCount);
    els.statMissed.textContent = String(evaluation.missedCount);
    els.statExtra.textContent = String(evaluation.extraCount);

    els.resultBeatsList.innerHTML = '';

    const SYMBOL_MAP = {
      on_time: '✓ ',
      early: '◀ ',
      late: '▶ ',
      missed: '✕ ',
    };

    evaluation.onsetOutcomes.forEach((o) => {
      const item = document.createElement('div');
      item.className = 'beat-feedback-item beat-feedback-item--' + o.status;

      const pos = document.createElement('span');
      pos.className = 'bf-pos';
      pos.textContent = formatBeatPosition(o.beat);

      const tag = document.createElement('span');
      tag.className = 'bf-tag' + (state.showTimingMs ? ' mono-num' : '');
      const sym = SYMBOL_MAP[o.status] || '';
      if (state.showTimingMs) {
        if (o.status === 'on_time') {
          tag.textContent = sym + 'On Time (' + (o.deltaMs >= 0 ? '+' : '') + o.deltaMs + ' ms)';
        } else if (o.status === 'early') {
          tag.textContent = sym + 'Early (' + o.deltaMs + ' ms)';
        } else if (o.status === 'late') {
          tag.textContent = sym + 'Late (+' + o.deltaMs + ' ms)';
        } else {
          tag.textContent = sym + 'Missed';
        }
      } else {
        if (o.status === 'on_time') {
          tag.textContent = sym + 'On Time';
        } else if (o.status === 'early') {
          tag.textContent = sym + 'Early';
        } else if (o.status === 'late') {
          tag.textContent = sym + 'Late';
        } else {
          tag.textContent = sym + 'Missed';
        }
      }

      item.appendChild(pos);
      item.appendChild(tag);
      els.resultBeatsList.appendChild(item);
    });

    evaluation.extraHits.forEach((hit) => {
      const item = document.createElement('div');
      item.className = 'beat-feedback-item beat-feedback-item--extra';

      const pos = document.createElement('span');
      pos.className = 'bf-pos';
      pos.textContent = formatBeatPosition(hit.beat);

      const tag = document.createElement('span');
      tag.className = 'bf-tag';
      if (hit.reason === 'tied_note') {
        tag.textContent = '◆ Extra ' + hitWordCap + ' (tied note)';
      } else if (hit.reason === 'rest') {
        tag.textContent = '◆ Extra ' + hitWordCap + ' (rest)';
      } else {
        tag.textContent = '◆ Extra ' + hitWordCap;
      }

      item.appendChild(pos);
      item.appendChild(tag);
      els.resultBeatsList.appendChild(item);
    });
  }

  function renderCurrentQuestion() {
    const q = QUESTIONS[state.currentQuestionIdx];
    const existingResult = state.latestResults[q.id] || null;

    els.questionCounter.textContent = 'Question ' + (state.currentQuestionIdx + 1) + ' of ' + QUESTIONS.length;
    els.difficultyPill.textContent = q.difficulty;
    els.difficultyPill.className = 'diff-pill diff-pill--' + q.difficulty.toLowerCase();
    els.questionTitle.textContent = q.title;
    els.questionSubtitle.textContent = q.subtitle;
    els.notationSpecLabel.textContent = '4/4 Time · 2 Bars · ' + state.bpm + ' BPM';

    els.prevBtn.disabled = state.currentQuestionIdx === 0;
    els.nextBtn.textContent =
      state.currentQuestionIdx === QUESTIONS.length - 1 ? 'View Summary' : 'Next';

    resetVisualTrackers();
    renderQuestionStepper();
    renderQuestionNotation(q, existingResult);
    renderResultPanel(existingResult);
    updateAudioStatusUI();
    updateTransportButtons();
  }

  function renderSummaryView() {
    let totalScore = 0;
    let attemptedCount = 0;
    let passedCount = 0;
    let extraFailsCount = 0;
    let totalOnTime = 0;
    let totalExpected = 0;

    els.summaryTableBody.innerHTML = '';

    QUESTIONS.forEach((q, idx) => {
      const res = state.bestResults[q.id];
      totalExpected += q.expectedOnsets.length;

      if (res) {
        attemptedCount++;
        totalScore += res.scorePercent;
        totalOnTime += res.onTimeCount;
        if (res.failedExtraClaps) {
          extraFailsCount++;
        } else if (res.scorePercent >= 80) {
          passedCount++;
        }
      }

      const tr = document.createElement('tr');

      const tdNum = document.createElement('td');
      tdNum.className = 'mono-num';
      tdNum.textContent = 'Q' + q.id;

      const tdTitle = document.createElement('td');
      tdTitle.textContent = q.title;

      const tdDiff = document.createElement('td');
      const diffSpan = document.createElement('span');
      diffSpan.className = 'diff-pill diff-pill--' + q.difficulty.toLowerCase();
      diffSpan.textContent = q.difficulty;
      tdDiff.appendChild(diffSpan);

      const tdStatus = document.createElement('td');
      const statusBadge = document.createElement('span');
      if (!res) {
        statusBadge.className = 'badge badge--neutral';
        statusBadge.textContent = 'Not Attempted';
      } else if (res.failedExtraClaps) {
        statusBadge.className = 'diff-pill diff-pill--hard';
        statusBadge.textContent = 'Failed (Extra Hits)';
      } else if (res.scorePercent >= 80) {
        statusBadge.className = 'diff-pill diff-pill--easy';
        statusBadge.textContent = res.scorePercent === 100 ? 'Perfect' : 'Passed';
      } else {
        statusBadge.className = 'diff-pill diff-pill--medium';
        statusBadge.textContent = 'Needs Practice';
      }
      tdStatus.appendChild(statusBadge);

      const tdOnTime = document.createElement('td');
      tdOnTime.className = 'mono-num';
      tdOnTime.textContent = (res ? res.onTimeCount : 0) + ' / ' + q.expectedOnsets.length;

      const tdScore = document.createElement('td');
      tdScore.className = 'mono-num';
      tdScore.textContent = res ? res.scorePercent + '%' : '—';

      const tdAction = document.createElement('td');
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--secondary btn--sm';
      retryBtn.textContent = res ? 'Retry' : 'Try';
      retryBtn.addEventListener('click', () => {
        state.currentQuestionIdx = idx;
        switchView('quiz');
      });
      tdAction.appendChild(retryBtn);

      tr.appendChild(tdNum);
      tr.appendChild(tdTitle);
      tr.appendChild(tdDiff);
      tr.appendChild(tdStatus);
      tr.appendChild(tdOnTime);
      tr.appendChild(tdScore);
      tr.appendChild(tdAction);
      els.summaryTableBody.appendChild(tr);
    });

    const avgAcrossAll = Math.round(totalScore / QUESTIONS.length);
    els.sumAvgScore.textContent = avgAcrossAll + '%';
    els.sumOnsets.textContent = totalOnTime + ' / ' + totalExpected;
    els.sumPassed.textContent = passedCount + ' / ' + QUESTIONS.length;
    els.sumExtraFails.textContent = String(extraFailsCount);
  }

  // =========================================================================
  // 10. Event Bindings & Boot
  // =========================================================================
  function bindEvents() {
    els.brandHomeBtn.addEventListener('click', () => switchView('setup'));
    els.quizHomeBtn.addEventListener('click', () => switchView('setup'));
    els.summaryHomeBtn.addEventListener('click', () => switchView('setup'));

    els.bpmDownBtn.addEventListener('click', () => setBpm(state.bpm - 5));
    els.bpmUpBtn.addEventListener('click', () => setBpm(state.bpm + 5));
    els.bpmInput.addEventListener('change', () => setBpm(els.bpmInput.value));

    if (els.colorblindToggleBtn) {
      els.colorblindToggleBtn.addEventListener('click', () => setColorblindMode(!state.colorblindMode));
    }

    els.audioStatusPill.addEventListener('click', () => switchView('setup'));

    els.enableMicBtn.addEventListener('click', enableMicrophone);

    els.testMicBtn.addEventListener('click', () => {
      state.testingMic = !state.testingMic;
      els.testMicBtn.textContent = state.testingMic ? 'Stop Test' : 'Test Mic';
      els.testMicBtn.classList.toggle('btn--primary', state.testingMic);
      els.testMicBtn.classList.toggle('btn--secondary', !state.testingMic);
      if (state.testingMic) {
        state.testClapCount = 0;
        els.testClapCounter.textContent = '0';
      }
    });

    els.thresholdSlider.addEventListener('input', (e) => setThreshold(e.target.value));

    els.calibrateBtn.addEventListener('click', runCalibration);
    els.latencySlider.addEventListener('input', (e) => setLatencyOffset(e.target.value));
    els.latencyInput.addEventListener('change', (e) => setLatencyOffset(e.target.value));

    els.startQuizBtn.addEventListener('click', () => switchView('quiz'));
    els.skipSetupBtn.addEventListener('click', () => switchView('quiz'));
    els.openSetupInlineBtn.addEventListener('click', () => switchView('setup'));

    els.inputModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => setInputMode(btn.dataset.inputMode));
    });

    if (els.showTimingToggle) {
      els.showTimingToggle.addEventListener('change', (e) => {
        state.showTimingMs = Boolean(e.target.checked);
        saveSettings();
        const q = QUESTIONS[state.currentQuestionIdx];
        const latest = state.latestResults[q.id] || null;
        if (latest) {
          renderQuestionNotation(q, latest);
          renderResultPanel(latest);
        }
      });
    }

    els.previewBtn.addEventListener('click', startPreview);
    els.recordBtn.addEventListener('click', startRecording);

    function retryCurrentQuestion() {
      stopActiveTransport();
      const q = QUESTIONS[state.currentQuestionIdx];
      delete state.latestResults[q.id];
      renderCurrentQuestion();
    }

    function goToPrevQuestion() {
      if (state.currentQuestionIdx > 0) {
        stopActiveTransport();
        state.currentQuestionIdx -= 1;
        renderCurrentQuestion();
      }
    }

    function goToNextQuestion() {
      stopActiveTransport();
      if (state.currentQuestionIdx < QUESTIONS.length - 1) {
        state.currentQuestionIdx += 1;
        renderCurrentQuestion();
      } else {
        switchView('summary');
      }
    }

    els.retryBtn.addEventListener('click', retryCurrentQuestion);
    els.prevBtn.addEventListener('click', goToPrevQuestion);
    els.nextBtn.addEventListener('click', goToNextQuestion);

    els.restartQuizBtn.addEventListener('click', () => {
      state.latestResults = {};
      state.bestResults = {};
      state.currentQuestionIdx = 0;
      switchView('quiz');
    });

    els.recalibrateBtn.addEventListener('click', () => switchView('setup'));

    document.addEventListener('keydown', (e) => {
      if (state.view !== 'quiz') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const activeEl = document.activeElement;
      const activeTag = activeEl ? activeEl.tagName : '';
      const isTextOrNumberInput =
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        (activeTag === 'INPUT' && activeEl.type !== 'checkbox');
      if (isTextOrNumberInput) return;

      const isSpace = e.code === 'Space' || e.key === ' ';

      // Spacebar Tap Mode: Space taps during recording, and never accidentally starts a new take
      if (state.inputMode === 'spacebar' && isSpace) {
        e.preventDefault();
        if (state.mode === 'recording' && !e.repeat && captureSession && audioCtx) {
          const nowWall = performance.now();
          if (nowWall - lastOnsetWallMs >= COOLDOWN_MS) {
            lastOnsetWallMs = nowWall;
            const audioNow = audioCtx.currentTime;
            if (audioNow >= captureSession.listenStartSec && audioNow <= captureSession.listenEndSec) {
              const relMs = (audioNow - captureSession.refStartSec) * 1000;
              captureSession.detectedMs.push(relMs);
              if (captureSession.onHit) {
                captureSession.onHit(relMs);
              }
            }
          }
        }
        return;
      }

      if (e.repeat) return;

      // Start / Stop Recording shortcut
      if (state.inputMode === 'mic' && isSpace) {
        e.preventDefault();
        startRecording();
        return;
      }

      if (state.inputMode === 'spacebar' && e.code === 'Enter') {
        if (activeTag !== 'BUTTON' || document.activeElement === els.recordBtn) {
          e.preventDefault();
          startRecording();
        }
        return;
      }

      if (e.code === 'KeyP') {
        if (!els.previewBtn.disabled) {
          e.preventDefault();
          startPreview();
        }
        return;
      }

      if (e.code === 'KeyR') {
        e.preventDefault();
        retryCurrentQuestion();
        return;
      }

      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goToPrevQuestion();
        return;
      }

      if (e.code === 'ArrowRight') {
        e.preventDefault();
        goToNextQuestion();
      }
    });
  }

  function init() {
    setBpm(state.bpm);
    setThreshold(state.threshold);
    setLatencyOffset(state.latencyOffsetMs);
    setInputMode(state.inputMode);
    setColorblindMode(state.colorblindMode);
    updateAudioStatusUI();
    bindEvents();
  }

  init();
})(typeof window !== 'undefined' ? window : globalThis);
