import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
  Moon,
  Sun,
  Heart,
  Timer,
  Headphones,
  ChevronDown,
  Activity,
  Flame,
  Mountain,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ScrollProgressBar, BlurRevealHeading } from "@/components/ui/motion-primitives";
import SpotlightCard from "@/components/SpotlightCard";
import { useAuth } from "@/contexts/AuthContext";
import { fetchLatestUserDosha } from "@/lib/doshaService";
import { readGuestCache } from "@/lib/guestDoshaCache";

type DoshaTarget = "all" | "vata" | "pitta" | "kapha";

interface PranayamaExercise {
  id: string;
  name: string;
  subtitle: string;
  dosha: Exclude<DoshaTarget, "all"> | "all";
  description: string;
  benefit: string;
  steps: string[];
  phases: { inhale: number; hold: number; exhale: number };
}

interface MovementRoutine {
  id: string;
  title: string;
  dosha: Exclude<DoshaTarget, "all"> | "all";
  durationMinutes: number;
  intensity: "Gentle" | "Moderate" | "Energizing";
  summary: string;
  poses: { name: string; duration: string; cue: string }[];
}

interface MeditationSession {
  id: string;
  title: string;
  durationMinutes: number;
  dosha: Exclude<DoshaTarget, "all"> | "all";
  category: string;
  description: string;
  prompt: string;
  icon: typeof Moon;
}

const pranayamaExercises: PranayamaExercise[] = [
  {
    id: "nadi-shodhana",
    name: "Nadi Shodhana",
    subtitle: "Alternate Nostril Breathing",
    dosha: "vata",
    description: "Balances nervous energy and quiets racing thoughts.",
    benefit: "Calms anxiety, supports focus, and steadies breath.",
    steps: [
      "Sit tall with relaxed shoulders.",
      "Close your right nostril gently and inhale through the left for 4 seconds.",
      "Hold softly for 4 seconds, then exhale through the right nostril for 4 seconds.",
    ],
    phases: { inhale: 4, hold: 4, exhale: 4 },
  },
  {
    id: "sheetali",
    name: "Sheetali",
    subtitle: "Cooling Breath",
    dosha: "pitta",
    description: "Cools internal heat and eases irritability.",
    benefit: "Reduces heat, refreshes focus, and relaxes tension.",
    steps: [
      "Curl the sides of your tongue (or lightly part your teeth).",
      "Inhale smoothly as if sipping cool air for 4 seconds.",
      "Close your mouth, pause 2 seconds, and exhale through your nose for 6 seconds.",
    ],
    phases: { inhale: 4, hold: 2, exhale: 6 },
  },
  {
    id: "bhramari",
    name: "Bhramari",
    subtitle: "Humming Bee Breath",
    dosha: "all",
    description: "Gentle vibration that relaxes the jaw and nervous system.",
    benefit: "Eases mental tension and prepares the body for sleep.",
    steps: [
      "Close your eyes and place your hands softly over your ears or cheeks.",
      "Inhale smoothly through your nose for 4 seconds.",
      "Exhale slowly for 8 seconds while making a soft steady hum.",
    ],
    phases: { inhale: 4, hold: 0, exhale: 8 },
  },
  {
    id: "kapalabhati-gentle",
    name: "Energizing 4-2-4",
    subtitle: "Kapha Clearing Rhythm",
    dosha: "kapha",
    description: "Crisp, uplifting breath to lift morning heaviness.",
    benefit: "Clears sluggishness and brightens alertness.",
    steps: [
      "Sit upright with an open chest.",
      "Inhale briskly through the nose for 4 seconds.",
      "Hold 2 seconds and exhale cleanly for 4 seconds.",
    ],
    phases: { inhale: 4, hold: 2, exhale: 4 },
  },
];

const movementRoutines: MovementRoutine[] = [
  {
    id: "vata-grounding",
    title: "Slow Grounding Flow",
    dosha: "vata",
    durationMinutes: 12,
    intensity: "Gentle",
    summary: "Warm, floor-based postures to settle joints and calm restlessness.",
    poses: [
      { name: "Cat-Cow (Marjaryasana)", duration: "3 min", cue: "Move slowly with each inhale and exhale." },
      { name: "Child's Pose (Balasana)", duration: "3 min", cue: "Rest forehead down and lengthen the lower back." },
      { name: "Seated Forward Fold", duration: "3 min", cue: "Keep knees softly bent; breathe into the hips." },
      { name: "Legs Up the Wall", duration: "3 min", cue: "Relax shoulders and let breathing soften." },
    ],
  },
  {
    id: "pitta-cooling",
    title: "Cooling Moon Sequence",
    dosha: "pitta",
    durationMinutes: 15,
    intensity: "Moderate",
    summary: "Unhurried hip and side-body stretches that release heat without strain.",
    poses: [
      { name: "Wide-Legged Side Stretch", duration: "4 min", cue: "Move smoothly without forcing depth." },
      { name: "Goddess Squat (Utkata Konasana)", duration: "3 min", cue: "Steady gaze, relaxed jaw." },
      { name: "Supine Spinal Twist", duration: "4 min", cue: "Wring out midday tension gently." },
      { name: "Savasana Cooling Rest", duration: "4 min", cue: "Let the belly soften with long exhales." },
    ],
  },
  {
    id: "kapha-energizing",
    title: "Uplifting Sun Salutation",
    dosha: "kapha",
    durationMinutes: 18,
    intensity: "Energizing",
    summary: "Rhythmic, warming movement to boost circulation and lightness.",
    poses: [
      { name: "Standing Chest Opener", duration: "3 min", cue: "Draw shoulder blades back and breathe deep." },
      { name: "Surya Namaskar (4–6 rounds)", duration: "8 min", cue: "Keep a steady, brisk pace." },
      { name: "Warrior II & Reverse Warrior", duration: "4 min", cue: "Engage legs and open ribs." },
      { name: "Standing Forward Release", duration: "3 min", cue: "Shake out tension in neck and arms." },
    ],
  },
  {
    id: "tridosha-desk",
    title: "Everyday Spine & Mobility Reset",
    dosha: "all",
    durationMinutes: 8,
    intensity: "Gentle",
    summary: "Quick reset for posture, neck stiffness, and afternoon clarity.",
    poses: [
      { name: "Neck & Shoulder Circles", duration: "2 min", cue: "Drop shoulders away from ears." },
      { name: "Standing Side Bends", duration: "2 min", cue: "Reach up before arching sideways." },
      { name: "Supported Backbend", duration: "2 min", cue: "Hands on lower back, lift chest gently." },
      { name: "Forward Hang", duration: "2 min", cue: "Soft knees, let arms hang heavy." },
    ],
  },
];

const sessions: MeditationSession[] = [
  {
    id: "1",
    title: "Morning Clarity",
    durationMinutes: 10,
    dosha: "all",
    category: "Morning",
    description: "Set a calm intention before checking messages.",
    prompt: "Notice three steady breaths and feel the weight of your feet on the floor.",
    icon: Sun,
  },
  {
    id: "2",
    title: "Pitta Cooling Pause",
    durationMinutes: 12,
    dosha: "pitta",
    category: "Cooling",
    description: "Cool mental heat and soften perfectionism.",
    prompt: "Imagine cool evening air across your forehead as you lengthen each exhale.",
    icon: Moon,
  },
  {
    id: "3",
    title: "Grounding Body Scan",
    durationMinutes: 15,
    dosha: "vata",
    category: "Grounding",
    description: "Anchor scattered energy from head to toe.",
    prompt: "Release tension slowly from jaw, shoulders, belly, and knees.",
    icon: Heart,
  },
  {
    id: "4",
    title: "Evening Wind-Down",
    durationMinutes: 20,
    dosha: "all",
    category: "Evening",
    description: "Transition gently toward restful sleep.",
    prompt: "Let the day settle. Count down calmly from ten on each out-breath.",
    icon: Moon,
  },
];

const ambientSounds = [
  { id: "rain", label: "Soft Rain", freq: 380 },
  { id: "ocean", label: "Ocean Waves", freq: 220 },
  { id: "forest", label: "Forest Breeze", freq: 480 },
  { id: "bowl", label: "Singing Bowl", freq: 174 },
] as const;

const doshaFilterButtons: { id: DoshaTarget; label: string; icon: React.ElementType }[] = [
  { id: "all", label: "All", icon: Sparkles },
  { id: "vata", label: "Vata", icon: Wind },
  { id: "pitta", label: "Pitta", icon: Flame },
  { id: "kapha", label: "Kapha", icon: Mountain },
];

const Mindfulness = () => {
  const { user, session, profile } = useAuth();
  const [doshaFilter, setDoshaFilter] = useState<DoshaTarget>("all");

  // Pranayama Timer State
  const [selectedPranayama, setSelectedPranayama] = useState<PranayamaExercise>(pranayamaExercises[0]);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<"inhale" | "hold" | "exhale">("inhale");
  const [phaseTime, setPhaseTime] = useState(0);
  const [totalTime, setTotalTime] = useState(0);
  const [cycles, setCycles] = useState(0);
  const [showTechnique, setShowTechnique] = useState(false);

  // Movement Routine Timer
  const [activeRoutineId, setActiveRoutineId] = useState<string | null>(null);
  const [routineSecondsLeft, setRoutineSecondsLeft] = useState(0);
  const [routineRunning, setRoutineRunning] = useState(false);

  // Guided Meditation Timer
  const [activeSession, setActiveSession] = useState<MeditationSession | null>(null);
  const [sessionSecondsLeft, setSessionSecondsLeft] = useState(0);
  const [sessionRunning, setSessionRunning] = useState(false);

  // Web Audio Ambient Soundscape
  const [activeSound, setActiveSound] = useState<string | null>(null);
  const [soundVolume, setSoundVolume] = useState([35]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const activeNodesRef = useRef<AudioNode[]>([]);

  // Load user's dosha preference
  useEffect(() => {
    let active = true;
    const apply = (raw?: string | null) => {
      if (!raw) return;
      const lower = raw.toLowerCase();
      if (lower === "vata" || lower === "pitta" || lower === "kapha") {
        setDoshaFilter(lower);
        const match = pranayamaExercises.find((p) => p.dosha === lower);
        if (match) setSelectedPranayama(match);
      }
    };
    const guest = readGuestCache();
    if (user?.id) {
      fetchLatestUserDosha(user.id, session?.access_token)
        .then((rec) => {
          if (active) apply(rec?.dominantDosha || profile?.dominant_dosha || guest?.primaryDosha);
        })
        .catch(() => {
          if (active) apply(profile?.dominant_dosha || guest?.primaryDosha);
        });
    } else if (guest?.primaryDosha) {
      apply(guest.primaryDosha);
    }
    return () => {
      active = false;
    };
  }, [user?.id, session?.access_token, profile?.dominant_dosha]);

  // Pranayama interval
  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => {
      setPhaseTime((prev) => {
        const currentMax = selectedPranayama.phases[currentPhase];
        if (prev + 1 >= currentMax) {
          if (currentPhase === "inhale") {
            setCurrentPhase(selectedPranayama.phases.hold > 0 ? "hold" : "exhale");
          } else if (currentPhase === "hold") {
            setCurrentPhase("exhale");
          } else {
            setCurrentPhase("inhale");
            setCycles((c) => c + 1);
          }
          return 0;
        }
        return prev + 1;
      });
      setTotalTime((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isTimerRunning, currentPhase, selectedPranayama]);

  // Movement routine timer
  useEffect(() => {
    if (!routineRunning || routineSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setRoutineSecondsLeft((s) => {
        if (s <= 1) {
          setRoutineRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [routineRunning, routineSecondsLeft]);

  // Guided meditation timer
  useEffect(() => {
    if (!sessionRunning || sessionSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSessionSecondsLeft((s) => {
        if (s <= 1) {
          setSessionRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionRunning, sessionSecondsLeft]);

  // Clean up Web Audio on unmount
  useEffect(() => {
    return () => {
      stopAmbientAudio();
    };
  }, []);

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = soundVolume[0] / 400;
    }
  }, [soundVolume]);

  const stopAmbientAudio = () => {
    activeNodesRef.current.forEach((n) => {
      try {
        if ("stop" in n && typeof (n as OscillatorNode).stop === "function") {
          (n as OscillatorNode).stop();
        }
        n.disconnect();
      } catch {
        // ignore already stopped
      }
    });
    activeNodesRef.current = [];
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => undefined);
    }
    audioCtxRef.current = null;
    gainNodeRef.current = null;
  };

  const toggleAmbientSound = (soundId: string, baseFreq: number) => {
    if (activeSound === soundId) {
      stopAmbientAudio();
      setActiveSound(null);
      return;
    }
    stopAmbientAudio();

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = soundVolume[0] / 400;
      gain.connect(ctx.destination);

      if (soundId === "bowl") {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = "sine";
        osc2.type = "sine";
        osc1.frequency.value = baseFreq;
        osc2.frequency.value = baseFreq * 1.5;
        osc1.connect(gain);
        osc2.connect(gain);
        osc1.start();
        osc2.start();
        activeNodesRef.current = [osc1, osc2, gain];
      } else {
        // Gentle filtered noise for Rain / Ocean / Forest
        const bufferSize = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          output[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = output[i];
          output[i] *= 2.5;
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = baseFreq;

        noise.connect(filter);
        filter.connect(gain);
        noise.start();
        activeNodesRef.current = [noise, filter, gain];
      }

      audioCtxRef.current = ctx;
      gainNodeRef.current = gain;
      setActiveSound(soundId);
    } catch {
      setActiveSound(soundId);
    }
  };

  const resetTimer = () => {
    setIsTimerRunning(false);
    setCurrentPhase("inhale");
    setPhaseTime(0);
    setTotalTime(0);
    setCycles(0);
  };

  const breatheCircleScale = () => {
    if (currentPhase === "inhale") return 1 + (phaseTime / selectedPranayama.phases.inhale) * 0.25;
    if (currentPhase === "exhale") return 1.25 - (phaseTime / selectedPranayama.phases.exhale) * 0.25;
    return 1.25;
  };

  const formatSecs = (secs: number) =>
    `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  const filteredMovement = movementRoutines.filter(
    (r) => doshaFilter === "all" || r.dosha === "all" || r.dosha === doshaFilter
  );

  const filteredSessions = sessions.filter(
    (s) => doshaFilter === "all" || s.dosha === "all" || s.dosha === doshaFilter
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <ScrollProgressBar />
      <Navbar />

      <main className="flex-1 pt-24 pb-20">
        <div className="container mx-auto px-4 max-w-5xl space-y-8">
          {/* Clean Header + Dosha Filter */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border/60 pb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-secondary">
                <Activity className="w-3.5 h-3.5" />
                Exercise & Mindfulness
              </div>
              <BlurRevealHeading
                text="Move, Breathe, Restore"
                as="h1"
                className="font-display text-3xl md:text-4xl text-foreground font-bold"
              />
              <p className="text-sm text-muted-foreground max-w-xl">
                Guided breathwork, dosha-aligned movement routines, and calm audio timers without visual noise.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
              {doshaFilterButtons.map((d) => {
                const Icon = d.icon;
                return (
                  <Button
                    key={d.id}
                    variant={doshaFilter === d.id ? "default" : "ghost"}
                    size="sm"
                    onClick={() => setDoshaFilter(d.id)}
                    className="gap-1.5 h-9 px-3 rounded-lg text-xs"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {d.label}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* 3 Clean Practice Tabs */}
          <Tabs defaultValue="breathwork" className="space-y-6">
            <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto flex-wrap justify-start">
              <TabsTrigger value="breathwork" className="gap-2 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[40px]">
                <Wind className="w-4 h-4" />
                Breathwork
              </TabsTrigger>
              <TabsTrigger value="movement" className="gap-2 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[40px]">
                <Activity className="w-4 h-4" />
                Movement & Yoga
              </TabsTrigger>
              <TabsTrigger value="meditation" className="gap-2 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[40px]">
                <Headphones className="w-4 h-4" />
                Meditation & Sound
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: PRANAYAMA BREATHWORK */}
            <TabsContent value="breathwork" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Clean Timer Card */}
                <Card className="lg:col-span-7 border-border/70">
                  <CardContent className="p-6 md:p-8 flex flex-col items-center space-y-6">
                    <div className="text-center space-y-1">
                      <Badge variant="outline" className="text-xs capitalize font-normal">
                        {selectedPranayama.dosha === "all" ? "Tridoshic" : `${selectedPranayama.dosha} focus`}
                      </Badge>
                      <h2 className="font-display text-2xl font-bold text-foreground">
                        {selectedPranayama.name}
                      </h2>
                      <p className="text-sm text-muted-foreground">{selectedPranayama.subtitle}</p>
                    </div>

                    {/* Minimal Breathing Ring */}
                    <div
                      className="relative w-52 h-52 flex items-center justify-center"
                      role="status"
                      aria-live="polite"
                    >
                      <div className="absolute inset-0 rounded-full border-2 border-border/60" />
                      <motion.div
                        className="w-36 h-36 rounded-full bg-gradient-to-br from-primary to-primary/80 text-primary-foreground flex flex-col items-center justify-center shadow-soft"
                        animate={{ scale: isTimerRunning ? breatheCircleScale() : 1 }}
                        transition={{ duration: 0.95, ease: "easeInOut" }}
                      >
                        <span className="text-xl font-display capitalize">
                          {isTimerRunning ? currentPhase : "Ready"}
                        </span>
                        {isTimerRunning && (
                          <span className="text-3xl font-display font-bold mt-1">
                            {selectedPranayama.phases[currentPhase] - phaseTime}
                          </span>
                        )}
                      </motion.div>
                    </div>

                    <div className="flex items-center gap-8 text-sm">
                      <div className="text-center">
                        <div className="text-xl font-display font-bold text-foreground">{cycles}</div>
                        <div className="text-xs text-muted-foreground">Cycles</div>
                      </div>
                      <div className="text-center">
                        <div className="text-xl font-display font-bold text-foreground">{formatSecs(totalTime)}</div>
                        <div className="text-xs text-muted-foreground">Elapsed</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <Button
                        size="lg"
                        onClick={() => setIsTimerRunning((r) => !r)}
                        className="gap-2 px-6 rounded-xl"
                      >
                        {isTimerRunning ? (
                          <>
                            <Pause className="w-4 h-4" /> Pause
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" /> Start
                          </>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Reset breathing timer"
                        onClick={resetTimer}
                        className="h-11 w-11 rounded-xl"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </Button>
                    </div>

                    {/* Collapsible Step-by-Step Technique */}
                    <Collapsible open={showTechnique} onOpenChange={setShowTechnique} className="w-full pt-2 border-t border-border/50">
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="w-full flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground py-1"
                        >
                          <span>{showTechnique ? "Hide technique & benefits" : "How to practice & benefits"}</span>
                          <ChevronDown className={`w-4 h-4 transition-transform ${showTechnique ? "rotate-180" : ""}`} />
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-3 space-y-2 text-sm text-muted-foreground">
                        <p className="text-foreground/90 font-medium">{selectedPranayama.benefit}</p>
                        <ol className="space-y-1.5 list-decimal list-inside">
                          {selectedPranayama.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </CollapsibleContent>
                    </Collapsible>
                  </CardContent>
                </Card>

                {/* Exercise Picker */}
                <div className="lg:col-span-5 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1">
                    Choose a Breathing Pattern
                  </h3>
                  {pranayamaExercises.map((ex) => {
                    const active = selectedPranayama.id === ex.id;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setSelectedPranayama(ex);
                          resetTimer();
                        }}
                        className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                          active
                            ? "bg-card border-secondary shadow-xs"
                            : "bg-card/60 border-border/70 hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-display font-semibold text-base text-foreground">
                              {ex.name}
                            </div>
                            <div className="text-xs text-muted-foreground">{ex.subtitle}</div>
                          </div>
                          <Badge variant={active ? "secondary" : "outline"} className="text-xs font-mono shrink-0">
                            <Timer className="w-3 h-3 mr-1" />
                            {ex.phases.inhale}-{ex.phases.hold}-{ex.phases.exhale}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: MOVEMENT & YOGA */}
            <TabsContent value="movement" className="space-y-6">
              {activeRoutineId && (
                <Card className="border-secondary/40 bg-secondary/5">
                  <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-secondary font-semibold">
                        Active Routine
                      </span>
                      <div className="font-display text-lg font-bold text-foreground">
                        {movementRoutines.find((r) => r.id === activeRoutineId)?.title}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-2xl font-bold tabular-nums">
                        {formatSecs(routineSecondsLeft)}
                      </span>
                      <Button
                        size="sm"
                        variant={routineRunning ? "outline" : "default"}
                        onClick={() => setRoutineRunning((r) => !r)}
                        className="gap-1.5"
                      >
                        {routineRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        {routineRunning ? "Pause" : "Resume"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setActiveRoutineId(null);
                          setRoutineRunning(false);
                        }}
                      >
                        Stop
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMovement.map((routine) => (
                  <SpotlightCard key={routine.id} className="p-5 border border-border/70 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="text-xs capitalize font-normal">
                          {routine.dosha === "all" ? "All Doshas" : `${routine.dosha} balance`}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {routine.durationMinutes} min • {routine.intensity}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-xl font-bold text-foreground">{routine.title}</h3>
                        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{routine.summary}</p>
                      </div>

                      {/* Collapsible Pose Sequence */}
                      <Accordion type="single" collapsible>
                        <AccordionItem value="poses" className="border-none">
                          <AccordionTrigger className="py-2 text-xs font-medium text-secondary hover:no-underline">
                            View {routine.poses.length} postures & cues
                          </AccordionTrigger>
                          <AccordionContent className="pt-2 space-y-2">
                            {routine.poses.map((pose) => (
                              <div key={pose.name} className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-xs">
                                <div className="flex items-center justify-between font-semibold text-foreground">
                                  <span>{pose.name}</span>
                                  <span className="text-muted-foreground font-normal">{pose.duration}</span>
                                </div>
                                <p className="text-muted-foreground mt-0.5">{pose.cue}</p>
                              </div>
                            ))}
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setActiveRoutineId(routine.id);
                        setRoutineSecondsLeft(routine.durationMinutes * 60);
                        setRoutineRunning(true);
                      }}
                      className="w-full gap-2 h-10 rounded-xl"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start {routine.durationMinutes}-min Timer
                    </Button>
                  </SpotlightCard>
                ))}
              </div>
            </TabsContent>

            {/* TAB 3: MEDITATION & AMBIENT SOUNDS */}
            <TabsContent value="meditation" className="space-y-6">
              {activeSession && (
                <Card className="border-secondary/40 bg-secondary/5">
                  <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs uppercase tracking-wider font-semibold text-secondary">
                        Now Practicing • {activeSession.category}
                      </div>
                      <h3 className="font-display text-xl font-bold text-foreground">
                        {activeSession.title}
                      </h3>
                      <p className="text-sm text-muted-foreground italic">"{activeSession.prompt}"</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-display text-2xl font-bold tabular-nums">
                        {formatSecs(sessionSecondsLeft)}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => setSessionRunning((r) => !r)}
                        className="gap-1.5"
                      >
                        {sessionRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        {sessionRunning ? "Pause" : "Resume"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setActiveSession(null);
                          setSessionRunning(false);
                        }}
                      >
                        End
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSessions.map((item) => {
                  const Icon = item.icon;
                  return (
                    <SpotlightCard key={item.id} className="p-5 border border-border/70 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-display text-lg font-bold text-foreground">{item.title}</h3>
                            <Badge variant="outline" className="text-xs font-normal">
                              {item.durationMinutes} min
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">{item.description}</p>
                        </div>
                      </div>

                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={`Start ${item.title}`}
                        onClick={() => {
                          setActiveSession(item);
                          setSessionSecondsLeft(item.durationMinutes * 60);
                          setSessionRunning(true);
                        }}
                        className="rounded-full shrink-0 h-10 w-10"
                      >
                        <Play className="w-4 h-4" />
                      </Button>
                    </SpotlightCard>
                  );
                })}
              </div>

              {/* Clean Ambient Soundscape Controls */}
              <Card className="border-border/70">
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      {activeSound ? (
                        <Volume2 className="w-5 h-5 text-secondary" />
                      ) : (
                        <VolumeX className="w-5 h-5 text-muted-foreground" />
                      )}
                      <div>
                        <h3 className="font-display text-lg font-bold text-foreground">Ambient Soundscapes</h3>
                        <p className="text-xs text-muted-foreground">Gentle procedural audio generated quietly in your browser.</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 w-full sm:w-48">
                      <span className="text-xs text-muted-foreground">Vol</span>
                      <Slider
                        aria-label="Ambient sound volume"
                        value={soundVolume}
                        onValueChange={setSoundVolume}
                        max={100}
                        step={5}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {ambientSounds.map((sound) => {
                      const playing = activeSound === sound.id;
                      return (
                        <Button
                          key={sound.id}
                          variant={playing ? "default" : "outline"}
                          size="sm"
                          onClick={() => toggleAmbientSound(sound.id, sound.freq)}
                          className="rounded-xl gap-2 h-10 px-4 text-xs md:text-sm"
                        >
                          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          {sound.label}
                        </Button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Mindfulness;
