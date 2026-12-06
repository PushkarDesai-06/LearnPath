import {
  BookOpen,
  Layers,
  MessagesSquare,
  Route,
  Target,
} from "@/components/icons";
import { ExplainDemo } from "./ExplainDemo";
import { FeatureCard } from "./FeatureCard";
import { FlashcardDemo } from "./FlashcardDemo";
import { Heatmap } from "./Heatmap";
import { PathDemo } from "./PathDemo";
import { QuizDemo } from "./QuizDemo";
import { ScrollReveal } from "./ScrollReveal";
import { TutorDemo } from "./TutorDemo";

export function Features() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="lp-anchor lp-band lp-band-aurora py-20 sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4">
        <ScrollReveal className="mx-auto max-w-xl text-center">
          <h2
            id="features-heading"
            className="h-display lp-gradient-text text-3xl sm:text-4xl"
          >
            Built to teach, not to play videos
          </h2>
          <p className="text-muted-foreground mt-3 text-[15px]">
            Try the demos. They behave like the real thing, with made up data.
          </p>
        </ScrollReveal>

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          <FeatureCard
            className="lg:col-span-2"
            icon={
              <Target className="group-hover:scale-110 group-hover:rotate-12" />
            }
            title="Adaptive quiz"
            text="Questions span difficulty bands, and every answer, including I don't know, reshapes the estimate of where you stand."
          >
            <QuizDemo />
          </FeatureCard>
          <FeatureCard
            className="lg:col-span-2"
            delay={80}
            icon={
              <BookOpen className="group-hover:-rotate-6 group-hover:scale-110" />
            }
            title="Interactive lessons"
            text="Lessons are written for your level. If a block does not land, ask for it simpler, as an analogy, or with an example."
          >
            <ExplainDemo />
          </FeatureCard>
          <FeatureCard
            className="md:col-span-2 lg:col-span-2"
            delay={160}
            icon={
              <MessagesSquare className="group-hover:-translate-y-0.5 group-hover:scale-110" />
            }
            title="Personal tutor"
            text="Walks you through each lesson block by block and answers doubts about what's on screen, without burying you in what comes later."
          >
            <TutorDemo />
          </FeatureCard>
          <FeatureCard
            className="lg:col-span-3"
            icon={
              <Route className="group-hover:translate-x-0.5 group-hover:-rotate-12" />
            }
            title="A path that adapts"
            text="Mastered topics are skipped and slipping ones come back. The path reorders itself within the prerequisite order."
          >
            <PathDemo />
          </FeatureCard>
          <FeatureCard
            className="lg:col-span-3"
            delay={80}
            icon={<Layers className="group-hover:rotate-180" />}
            title="Review that sticks"
            text="Flashcards are generated from each lesson and scheduled for spaced review, so what you learn stays learned."
          >
            <div className="bg-surface-2 border-border flex flex-col gap-4 rounded-xl border p-3.5">
              <FlashcardDemo />
              <Heatmap />
            </div>
          </FeatureCard>
        </div>
      </div>
    </section>
  );
}
