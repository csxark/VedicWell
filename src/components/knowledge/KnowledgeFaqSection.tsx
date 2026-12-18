import React, { useState, useMemo } from "react";
import { HelpCircle, Search } from "lucide-react";
import { faqData } from "@/data/knowledge/agniCombinationsFaqData";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const KnowledgeFaqSection: React.FC = () => {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");

  const filteredFaqs = useMemo(() => {
    return faqData.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.question.toLowerCase().includes(q) ||
          item.answer.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [search, category]);

  return (
    <div id="faq" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Frequently Asked Questions
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Practical answers on Ayurvedic eating, spices, dual-dosha balance, and daily habits.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search FAQs"
            placeholder="Search questions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 h-10 text-sm rounded-xl"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {["all", "general", "diet", "doshas", "preparation", "lifestyle"].map((cat) => (
            <Button
              key={cat}
              variant={category === cat ? "default" : "outline"}
              size="sm"
              onClick={() => setCategory(cat)}
              className="text-xs capitalize h-9 px-3 rounded-lg"
            >
              {cat === "all" ? "All" : cat}
            </Button>
          ))}
        </div>
      </div>

      <div className="bg-card rounded-2xl border border-border/70 p-4 md:p-6">
        <Accordion type="single" collapsible className="w-full space-y-2">
          {filteredFaqs.map((faq) => (
            <AccordionItem
              key={faq.id}
              value={faq.id}
              className="border border-border/60 rounded-xl px-4 data-[state=open]:bg-muted/30"
            >
              <AccordionTrigger className="text-left font-display text-sm md:text-base font-semibold hover:no-underline hover:text-secondary transition-colors py-3.5">
                <span className="flex items-start gap-2.5">
                  <HelpCircle className="w-4 h-4 text-secondary shrink-0 mt-1" />
                  <span>{faq.question}</span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground leading-relaxed pl-6 pr-2 pb-4">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        {filteredFaqs.length === 0 && (
          <div className="text-center py-8 text-sm text-muted-foreground">
            No questions match "{search}".
          </div>
        )}
      </div>
    </div>
  );
};
