import React from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Minimal top scroll progress bar using Framer Motion's useScroll + useSpring.
 */
export const ScrollProgressBar: React.FC<{ className?: string }> = ({ className }) => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      className={cn(
        "fixed top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-secondary via-accent to-primary origin-left z-[60] pointer-events-none",
        className
      )}
      style={{ scaleX }}
    />
  );
};

/**
 * Accessible scroll reveal container using Framer Motion.
 * Respects MotionConfig reducedMotion="user".
 */
interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
}

export const RevealSection: React.FC<RevealSectionProps> = ({
  children,
  className,
  delay = 0,
  yOffset = 14,
}) => (
  <motion.div
    initial={{ opacity: 0, y: yOffset }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: "some" }}
    transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
    className={className}
  >
    {children}
  </motion.div>
);

/**
 * Soft blur-to-crisp heading reveal inspired by React Bits BlurText,
 * implemented natively with Framer Motion.
 */
interface BlurRevealHeadingProps {
  text: string;
  className?: string;
  as?: "h1" | "h2" | "h3";
}

export const BlurRevealHeading: React.FC<BlurRevealHeadingProps> = ({
  text,
  className,
  as = "h1",
}) => {
  const words = text.split(" ");
  const Component = motion[as];

  return (
    <Component
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.045,
          },
        },
      }}
      className={className}
    >
      {words.map((word, idx) => (
        <motion.span
          key={`${word}-${idx}`}
          variants={{
            hidden: { opacity: 0, filter: "blur(6px)", y: 8 },
            visible: {
              opacity: 1,
              filter: "blur(0px)",
              y: 0,
              transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
            },
          }}
          className="inline-block mr-[0.26em] last:mr-0"
        >
          {word}
        </motion.span>
      ))}
    </Component>
  );
};

/**
 * Clean staggered container & item for minimal grids.
 */
export const StaggerGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <motion.div
    initial="hidden"
    whileInView="visible"
    viewport={{ once: true, amount: "some" }}
    variants={{
      hidden: {},
      visible: {
        transition: { staggerChildren: 0.05 },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 12 },
      visible: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);
