import { useState, useMemo, useEffect } from "react";
import { motion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ScrollProgressBar } from "@/components/ui/motion-primitives";
import { LotusIcon, LeafIcon } from "@/components/icons/SacredIcons";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { fetchLatestUserDosha, type UserDoshaRecord } from "@/lib/doshaService";
import {
  Sun,
  Moon,
  Droplets,
  Wind,
  Flame,
  Heart,
  Brain,
  Utensils,
  CheckCircle2,
  Circle,
  TrendingUp,
  Calendar,
  MessageCircle,
  Snowflake,
  Leaf,
} from "lucide-react";

// Dosha-specific recommendations
const doshaRecommendations = {
  vata: {
    icon: Wind,
    color: "from-sky-400 to-blue-300",
    rituals: [
      { title: "Grounding Meditation", time: "6:00 AM", duration: "15 min", icon: Brain, color: "bg-sky-100 text-sky-700 dark:bg-card dark:text-sky-300" },
      { title: "Warm Oil Abhyanga", time: "6:15 AM", duration: "15 min", icon: Heart, color: "bg-amber-100 text-amber-700 dark:bg-card dark:text-amber-300" },
      { title: "Ginger-Lemon Tea", time: "6:30 AM", duration: "5 min", icon: Droplets, color: "bg-yellow-100 text-yellow-700 dark:bg-card dark:text-yellow-300" },
      { title: "Nadi Shodhana Pranayama", time: "7:00 AM", duration: "10 min", icon: Wind, color: "bg-sky-100 text-sky-700 dark:bg-card dark:text-sky-300" },
      { title: "Warm Vata-Balancing Breakfast", time: "7:30 AM", duration: "20 min", icon: Utensils, color: "bg-orange-100 text-orange-700 dark:bg-card dark:text-orange-300" },
      { title: "Midday Warm Soup", time: "12:00 PM", duration: "15 min", icon: Utensils, color: "bg-orange-100 text-orange-700 dark:bg-card dark:text-orange-300" },
      { title: "Calming Yoga Nidra", time: "6:00 PM", duration: "20 min", icon: LeafIcon, color: "bg-green-100 text-green-700 dark:bg-card dark:text-green-300" },
      { title: "Warm Milk & Nutmeg", time: "9:00 PM", duration: "5 min", icon: Moon, color: "bg-indigo-100 text-indigo-700 dark:bg-card dark:text-indigo-300" },
    ],
    tip: "Embrace warmth, routine, and nourishment. Favor cooked foods, warm beverages, and calming activities. Avoid cold, dry, and raw foods.",
    foods: ["Sweet potatoes", "Ghee", "Warm soups", "Sesame oil", "Cinnamon"],
  },
  pitta: {
    icon: Flame,
    color: "from-orange-400 to-amber-300",
    rituals: [
      { title: "Cooling Meditation", time: "6:00 AM", duration: "15 min", icon: Brain, color: "bg-emerald-100 text-emerald-700 dark:bg-card dark:text-emerald-300" },
      { title: "Coconut Oil Abhyanga", time: "6:15 AM", duration: "15 min", icon: Heart, color: "bg-sky-100 text-sky-700 dark:bg-card dark:text-sky-300" },
      { title: "Mint & Cucumber Water", time: "6:30 AM", duration: "5 min", icon: Droplets, color: "bg-teal-100 text-teal-700 dark:bg-card dark:text-teal-300" },
      { title: "Sheetali Pranayama", time: "7:00 AM", duration: "10 min", icon: Wind, color: "bg-sky-100 text-sky-700 dark:bg-card dark:text-sky-300" },
      { title: "Pitta-Cooling Breakfast", time: "7:30 AM", duration: "20 min", icon: Utensils, color: "bg-green-100 text-green-700 dark:bg-card dark:text-green-300" },
      { title: "Rose Water Eye Wash", time: "12:00 PM", duration: "5 min", icon: Droplets, color: "bg-pink-100 text-pink-700 dark:bg-card dark:text-pink-300" },
      { title: "Moonlight Walk", time: "7:00 PM", duration: "20 min", icon: Moon, color: "bg-indigo-100 text-indigo-700 dark:bg-card dark:text-indigo-300" },
      { title: "Cooling Aloe Vera Drink", time: "9:00 PM", duration: "5 min", icon: Leaf, color: "bg-emerald-100 text-emerald-700 dark:bg-card dark:text-emerald-300" },
    ],
    tip: "Stay cool and balanced. Favor sweet, bitter, and astringent tastes. Avoid spicy, sour, and fermented foods. Spend time near water.",
    foods: ["Cucumber", "Coconut", "Mint", "Sweet fruits", "Leafy greens"],
  },
  kapha: {
    icon: Snowflake,
    color: "from-emerald-400 to-green-300",
    rituals: [
      { title: "Energizing Meditation", time: "5:30 AM", duration: "15 min", icon: Brain, color: "bg-amber-100 text-amber-700 dark:bg-card dark:text-amber-300" },
      { title: "Dry Brushing (Garshana)", time: "5:45 AM", duration: "10 min", icon: Heart, color: "bg-rose-100 text-rose-700 dark:bg-card dark:text-rose-300" },
      { title: "Warm Honey-Lemon Water", time: "6:00 AM", duration: "5 min", icon: Droplets, color: "bg-yellow-100 text-yellow-700 dark:bg-card dark:text-yellow-300" },
      { title: "Kapalabhati Pranayama", time: "6:15 AM", duration: "10 min", icon: Wind, color: "bg-orange-100 text-orange-700 dark:bg-card dark:text-orange-300" },
      { title: "Light Kapha Breakfast", time: "7:00 AM", duration: "15 min", icon: Utensils, color: "bg-green-100 text-green-700 dark:bg-card dark:text-green-300" },
      { title: "Vigorous Sun Salutations", time: "12:00 PM", duration: "20 min", icon: Sun, color: "bg-amber-100 text-amber-700 dark:bg-card dark:text-amber-300" },
      { title: "Spiced Herbal Tea", time: "4:00 PM", duration: "5 min", icon: Utensils, color: "bg-orange-100 text-orange-700 dark:bg-card dark:text-orange-300" },
      { title: "Early Light Dinner", time: "6:30 PM", duration: "15 min", icon: Moon, color: "bg-indigo-100 text-indigo-700 dark:bg-card dark:text-indigo-300" },
    ],
    tip: "Stay active and light. Rise early, exercise vigorously, and favor pungent, bitter, and astringent tastes. Avoid heavy, oily, and sweet foods.",
    foods: ["Ginger", "Turmeric", "Honey", "Leafy greens", "Millet"],
  },
};

const quickActions = [
  { title: "Meal Plan", icon: Utensils, href: "/nutrition", color: "bg-primary" },
  { title: "Meditate", icon: Brain, href: "/mindfulness", color: "bg-accent" },
  { title: "AI Chat", icon: MessageCircle, href: "/symptom-checker", color: "bg-secondary" },
  { title: "Calendar", icon: Calendar, href: "#", color: "bg-muted-foreground" },
];

const weeklyProgress = [
  { day: "Mon", completed: 8, total: 8 },
  { day: "Tue", completed: 7, total: 8 },
  { day: "Wed", completed: 8, total: 8 },
  { day: "Thu", completed: 6, total: 8 },
  { day: "Fri", completed: 8, total: 8 },
  { day: "Sat", completed: 7, total: 8 },
  { day: "Sun", completed: 4, total: 8 },
];

const weeklyChartConfig = {
  completed: {
    label: "Rituals Completed",
    color: "hsl(var(--primary))",
  },
} satisfies ChartConfig;

const Dashboard = () => {
  const { user, session, profile, loading } = useAuth();
  const [latestAssessment, setLatestAssessment] = useState<UserDoshaRecord | null>(null);
  const [isCheckingAssessment, setIsCheckingAssessment] = useState(true);

  useEffect(() => {
    if (!user?.id) {
      if (!loading) {
        setIsCheckingAssessment(false);
      }
      return;
    }

    let isCurrent = true;
    setIsCheckingAssessment(true);

    fetchLatestUserDosha(user.id, session?.access_token)
      .then((record) => {
        if (isCurrent) {
          setLatestAssessment(record);
          setIsCheckingAssessment(false);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch assessment for dashboard:", err);
        if (isCurrent) {
          setIsCheckingAssessment(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [user?.id, session?.access_token, loading]);

  // Derive current dosha dynamically before conditional early returns so hooks
  // are always invoked in the exact same order across every render.
  const dominant = latestAssessment?.dominantDosha || profile?.dominant_dosha?.toLowerCase();
  const doshaType = (
    dominant && dominant in doshaRecommendations ? dominant : "vata"
  ) as "vata" | "pitta" | "kapha";
  const doshaData = doshaRecommendations[doshaType];
  const DoshaIcon = doshaData.icon;

  const initialRituals = useMemo(
    () => doshaData.rituals.map((r, i) => ({ ...r, id: i + 1, completed: false })),
    [doshaData]
  );

  const [rituals, setRituals] = useState(initialRituals);
  const [hideCompleted, setHideCompleted] = useState(false);

  // Reset rituals when dosha changes
  useEffect(() => {
    setRituals(initialRituals);
  }, [initialRituals]);

  if (!loading && !user) {
    return <Navigate to="/auth" replace />;
  }

  // Show clean loading state while verifying auth & completed assessment
  if (loading || isCheckingAssessment) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <LotusIcon className="w-16 h-16 text-secondary animate-pulse mb-4" />
        <p className="text-muted-foreground text-sm font-medium">Verifying your wellness profile...</p>
      </div>
    );
  }

  const hasCompletedAssessment = Boolean(
    dominant && (latestAssessment?.status === "completed" || profile?.assessment_completed || profile?.dominant_dosha)
  );

  // Issue 2 Gate: If no completed assessment exists, redirect immediately to /assessment
  if (!hasCompletedAssessment || !dominant) {
    return <Navigate to="/assessment" replace state={{ reason: "assessment_required" }} />;
  }

  const toggleRitual = (id: number) => {
    setRituals(prev =>
      prev.map(r => (r.id === id ? { ...r, completed: !r.completed } : r))
    );
  };

  const completedCount = rituals.filter(r => r.completed).length;
  const progress = (completedCount / rituals.length) * 100;
  const displayName = profile?.full_name || user?.email?.split("@")[0] || "Friend";
  const visibleRituals = hideCompleted ? rituals.filter((r) => !r.completed) : rituals;

  return (
    <div className="min-h-screen bg-background">
      <ScrollProgressBar />
      <Navbar />
      <main className="pt-28 pb-20">
        <div className="container mx-auto px-4">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-10"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div>
                <h1 className="font-display text-3xl md:text-4xl text-foreground mb-2">
                  Namaste, {displayName} 🙏
                </h1>
                <p className="text-muted-foreground">
                  Your personalized {doshaType.charAt(0).toUpperCase() + doshaType.slice(1)} wellness journey
                </p>
              </div>

              {/* Dosha Badge */}
              <div className="flex items-center gap-4 flex-wrap">
                <div className={`px-6 py-3 rounded-2xl bg-gradient-to-r ${doshaData.color} text-white font-semibold shadow-soft flex items-center gap-2`}>
                  <DoshaIcon className="w-5 h-5" />
                  <span>{doshaType.charAt(0).toUpperCase() + doshaType.slice(1)} Dosha</span>
                  {latestAssessment?.confidence && (
                    <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full font-normal ml-1">
                      {Math.round(latestAssessment.confidence * 100)}% Match
                    </span>
                  )}
                </div>
                {latestAssessment?.secondaryDosha && (
                  <div className="glass-card px-4 py-3 rounded-xl text-sm text-muted-foreground flex items-center gap-1.5">
                    <span className="text-xs uppercase tracking-wider">Secondary:</span>
                    <span className="font-semibold text-foreground capitalize">
                      {latestAssessment.secondaryDosha}
                    </span>
                    {latestAssessment.secondaryConfidence && (
                      <span className="text-xs">
                        ({Math.round(latestAssessment.secondaryConfidence * 100)}%)
                      </span>
                    )}
                  </div>
                )}
                {profile?.vata_percentage != null && !latestAssessment?.secondaryDosha && (
                  <div className="hidden md:flex glass-card px-4 py-3 rounded-xl gap-3 text-sm text-muted-foreground">
                    <span>V:{profile.vata_percentage}%</span>
                    <span>P:{profile.pitta_percentage}%</span>
                    <span>K:{profile.kapha_percentage}%</span>
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column */}
            <div className="lg:col-span-2 space-y-8">
              {/* Progress Overview */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="glass-card rounded-3xl p-8"
              >
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-display text-2xl text-foreground">Today's Progress</h2>
                  <span className="text-muted-foreground">
                    {completedCount}/{rituals.length} completed
                  </span>
                </div>

                <div className="h-4 bg-muted rounded-full overflow-hidden mb-4">
                  <motion.div
                    className="h-full bg-gradient-to-r from-primary to-primary/70"
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>

                <p className="text-muted-foreground">
                  {progress === 100
                    ? "🌟 Amazing! You've completed all your rituals today!"
                    : `Keep going! ${rituals.length - completedCount} more rituals to complete.`}
                </p>
              </motion.div>

              {/* Daily Rituals List */}
              <Card className="border-border/70">
                <CardHeader className="pb-4 flex flex-row items-center justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle className="font-display text-2xl text-foreground">
                      {doshaType.charAt(0).toUpperCase() + doshaType.slice(1)} Daily Rituals
                    </CardTitle>
                    <CardDescription className="text-sm mt-0.5">
                      Tap a ritual to mark it complete.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setHideCompleted((prev) => !prev)}
                      className="text-xs"
                    >
                      {hideCompleted ? "Show All" : "Hide Done"}
                    </Button>
                    <Link to="/assessment">
                      <Button variant="outline" size="sm" className="text-xs">Retake Quiz</Button>
                    </Link>
                  </div>
                </CardHeader>

                <CardContent className="space-y-2.5">
                  {visibleRituals.map((ritual) => (
                    <button
                      key={ritual.id}
                      type="button"
                      onClick={() => toggleRitual(ritual.id)}
                      className={`w-full text-left flex items-center gap-4 p-3.5 rounded-xl border transition-colors ${
                        ritual.completed
                          ? "bg-primary/5 border-primary/20"
                          : "bg-card hover:bg-muted/40 border-border/60"
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl ${ritual.color} flex items-center justify-center shrink-0`}>
                        <ritual.icon className="w-5 h-5" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className={`font-medium text-sm md:text-base truncate ${ritual.completed ? "text-muted-foreground line-through" : "text-foreground"}`}>
                          {ritual.title}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {ritual.time} • {ritual.duration}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {ritual.completed ? (
                          <CheckCircle2 className="w-5 h-5 text-primary" />
                        ) : (
                          <Circle className="w-5 h-5 text-muted-foreground" />
                        )}
                      </div>
                    </button>
                  ))}
                  {visibleRituals.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      All rituals completed for today.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Weekly Progress Chart */}
              <Card className="border-border/70">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-2xl text-foreground flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-primary" />
                    Weekly Overview
                  </CardTitle>
                  <CardDescription className="text-sm">
                    Rituals completed each day this week.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-2">
                  <ChartContainer config={weeklyChartConfig} className="h-[220px] w-full">
                    <BarChart data={weeklyProgress} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis domain={[0, 8]} tickLine={false} axisLine={false} fontSize={12} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="completed" fill="var(--color-completed)" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>
            </div>

            {/* Right Column */}
            <div className="space-y-8">
              {/* Quick Actions */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="glass-card rounded-3xl p-6"
              >
                <h2 className="font-display text-xl text-foreground mb-4">Quick Actions</h2>
                <div className="grid grid-cols-2 gap-3">
                  {quickActions.map((action) => (
                    <Link
                      key={action.title}
                      to={action.href}
                      className={`${action.color} text-primary-foreground p-4 rounded-xl text-center hover:opacity-90 transition-opacity`}
                    >
                      <action.icon className="w-6 h-6 mx-auto mb-2" />
                      <span className="text-sm font-medium">{action.title}</span>
                    </Link>
                  ))}
                </div>
              </motion.div>

              {/* Dosha Wisdom */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="glass-card rounded-3xl p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-secondary/10 flex items-center justify-center">
                    <LotusIcon className="w-6 h-6 text-secondary" />
                  </div>
                  <h2 className="font-display text-xl text-foreground">Daily Wisdom</h2>
                </div>
                <p className="text-foreground italic leading-relaxed">
                  "{doshaData.tip}"
                </p>
                <div className="mt-4 text-sm text-muted-foreground">
                  — Ayurvedic Tip for {doshaType.charAt(0).toUpperCase() + doshaType.slice(1)}
                </div>
              </motion.div>

              {/* Recommended Foods */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
                className="glass-card rounded-3xl p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
                    <Utensils className="w-6 h-6 text-accent" />
                  </div>
                  <h2 className="font-display text-xl text-foreground">Top Foods Today</h2>
                </div>
                <ul className="space-y-2">
                  {doshaData.foods.map((food) => (
                    <li key={food} className="flex items-center gap-2 text-foreground">
                      <LeafIcon className="w-4 h-4 text-accent" />
                      {food}
                    </li>
                  ))}
                </ul>
                <Link to="/nutrition" className="block mt-4">
                  <Button variant="outline" className="w-full" size="sm">
                    View Full Meal Plan
                  </Button>
                </Link>
              </motion.div>

              {/* AI Assistant Preview */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="glass-card rounded-3xl p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-secondary to-accent flex items-center justify-center animate-pulse-glow">
                    <MessageCircle className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg text-foreground">AI Symptom Checker</h2>
                    <p className="text-xs text-muted-foreground">Ayurvedic Wisdom</p>
                  </div>
                </div>
                <p className="text-muted-foreground text-sm mb-4">
                  Get personalized advice for symptoms, diet, and lifestyle based on your {doshaType} dosha.
                </p>
                <Link to="/symptom-checker">
                  <Button variant="saffron" className="w-full">
                    Check Symptoms
                  </Button>
                </Link>
              </motion.div>

              {/* Upgrade Card */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="bg-gradient-to-br from-primary to-primary/80 text-primary-foreground rounded-3xl p-6"
              >
                <h2 className="font-display text-xl mb-2">Unlock Premium</h2>
                <ul className="text-primary-foreground/80 text-sm space-y-2 mb-4">
                  <li>✦ Unlimited AI consultations</li>
                  <li>✦ Advanced meal planning</li>
                  <li>✦ Family sharing</li>
                  <li>✦ Practitioner Q&A</li>
                </ul>
                <Button variant="hero" className="w-full">
                  Upgrade Now
                </Button>
              </motion.div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Dashboard;
