"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, RefreshCw, SlidersHorizontal, Sparkles } from "lucide-react";
import ProductCard from "@/components/ProductCard";
import { useApp } from "@/components/providers";
import { productsApi } from "@/lib/services";
import { extractProductSizes, getSpecString } from "@/lib/format";
import type { ProductDetail } from "@/lib/types";

const steps = [
  {
    key: "sleep",
    title: "How do you usually sleep?",
    sub: "Your usual sleep position helps guide support and cushioning.",
    opts: [
      ["side", "Mostly on my side"],
      ["back", "Mostly on my back"],
      ["stomach", "Mostly on my stomach"],
      ["mixed", "I change positions"],
    ],
  },
  {
    key: "feel",
    title: "What mattress feel sounds right?",
    sub: "Think about the first feeling you want when you lie down.",
    opts: [
      ["soft", "Soft and cushioning"],
      ["medium", "Balanced and medium"],
      ["firm", "Firm and supportive"],
      ["unsure", "I'm still exploring"],
    ],
  },
  {
    key: "heat",
    title: "How do you feel about temperature at night?",
    sub: "We'll prioritize breathable builds if you sleep warm.",
    opts: [
      ["warm", "I tend to feel warm"],
      ["neutral", "Usually comfortable"],
      ["cool", "I prefer a cosy feel"],
    ],
  },
  {
    key: "sharing",
    title: "Who will use this mattress?",
    sub: "Think about everyday space and motion isolation.",
    opts: [
      ["solo", "Just me"],
      ["two", "Two people"],
      ["guest", "Guest room / occasional use"],
      ["child", "A child or teenager"],
    ],
  },
  {
    key: "size",
    title: "What size are you considering?",
    sub: "We'll prefer mattresses available in your size.",
    opts: [
      ["single", "Single"],
      ["double", "Double"],
      ["queen", "Queen"],
      ["king", "King"],
      ["unsure", "Not sure yet"],
    ],
  },
  {
    key: "budget",
    title: "What budget range feels comfortable?",
    sub: "Based on live catalog prices.",
    opts: [
      ["under10", "Under ₹10,000"],
      ["10to15", "₹10,000 – ₹15,000"],
      ["15to25", "₹15,000 – ₹25,000"],
      ["above25", "₹25,000+"],
      ["flexible", "Show me all options"],
    ],
  },
] as const;

function labelForAnswer(stepKey: string, val: string): string {
  const s = steps.find((x) => x.key === stepKey);
  const hit = s?.opts.find(([k]) => k === val);
  return hit ? hit[1] : val;
}

export default function Finder() {
  const { lang } = useApp();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [catalog, setCatalog] = useState<ProductDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    productsApi
      .list({ per_page: 50, in_stock: true }, { signal: ctrl.signal })
      .then((res) => setCatalog(res.items))
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load catalog.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, []);

  const hi = lang === "hi";
  const hg = lang === "hinglish";
  const tr = (en: string, h: string, g: string) => (hi ? h : hg ? g : en);
  const q = steps[step];

  const recommended = useMemo(() => {
    const scored = catalog.map((p) => {
      let score = p.is_featured ? 1 : 0;
      const text = `${p.name} ${p.category} ${p.short_description || ""} ${p.description || ""} ${JSON.stringify(p.specifications || {})}`.toLowerCase();
      const firmness = getSpecString(p, "firmness").toLowerCase();
      const priceRupees = p.selling_price_minor / 100;
      const sizes = extractProductSizes(p).map((s) => s.toLowerCase());

      // Sleep position
      if (answers.sleep === "side" && (text.includes("soft") || text.includes("memory") || text.includes("pressure"))) score += 2;
      if (answers.sleep === "back" && (text.includes("ortho") || text.includes("medium") || text.includes("support"))) score += 2;
      if (answers.sleep === "stomach" && (firmness.includes("firm") || text.includes("firm") || text.includes("ortho"))) score += 2;
      if (answers.sleep === "mixed" && (text.includes("hybrid") || text.includes("medium") || text.includes("dual"))) score += 2;

      // Feel
      if (answers.feel === "soft" && (firmness.includes("soft") || text.includes("plush"))) score += 3;
      if (answers.feel === "medium" && (firmness.includes("medium") || firmness.includes("balanced"))) score += 3;
      if (answers.feel === "firm" && firmness.includes("firm")) score += 3;

      // Heat / temperature
      if (answers.heat === "warm" && (text.includes("cool") || text.includes("latex") || text.includes("breathable") || text.includes("gel"))) score += 2;
      if (answers.heat === "cool" && (text.includes("cotton") || text.includes("memory") || text.includes("plush"))) score += 1;

      // Sharing
      if (answers.sharing === "two" && (text.includes("motion") || text.includes("dual") || text.includes("hybrid"))) score += 2;
      if (answers.sharing === "guest" && priceRupees < 15000) score += 1;
      if (answers.sharing === "child" && (text.includes("ortho") || text.includes("firm"))) score += 1;

      // Size availability
      if (answers.size && answers.size !== "unsure") {
        if (sizes.some((s) => s.includes(answers.size))) score += 2;
      }

      const isAccessory = /pillow|topper|protector|cover|sheet|cushion/i.test(`${p.category} ${p.name}`);
      if (isAccessory) score -= 5;

      // Budget (strong priority so chosen budget surfaces matching products first)
      if (answers.budget === "under10") score += priceRupees < 10000 ? 6 : -4;
      if (answers.budget === "10to15") score += priceRupees >= 10000 && priceRupees <= 15000 ? 6 : -2;
      if (answers.budget === "15to25") score += priceRupees >= 15000 && priceRupees <= 25000 ? 6 : -2;
      if (answers.budget === "above25") score += priceRupees > 25000 ? 6 : -2;

      return { p, score };
    });

    scored.sort((a, b) => b.score - a.score || a.p.selling_price_minor - b.p.selling_price_minor);
    return scored.slice(0, 3).map((x) => x.p);
  }, [catalog, answers]);

  const reset = () => {
    setStep(0);
    setAnswers({});
    setDone(false);
  };

  return (
    <div className="finder-page page-wrap">
      <div className="finder-intro">
        <div className="eyebrow">
          <Sparkles size={14} />{" "}
          {tr("THE COMFORT FINDER", "कंफर्ट फाइंडर", "COMFORT FINDER")}
        </div>
        <h1>
          {tr("A better fit starts with", "बेहतर चुनाव की शुरुआत", "Better fit ki shuruaat")}
          <br />
          <em>
            {tr("a few good questions.", "कुछ आसान सवालों से।", "kuch simple sawaalon se.")}
          </em>
        </h1>
        <p>
          {tr(
            "Answer six quick questions and we'll score our live catalog against your sleep preferences.",
            "छह आसान सवालों के जवाब दें और हम लाइव कैटलॉग से आपके लिए सही विकल्प सुझाएंगे।",
            "6 quick questions answer karein aur hum live catalog se best options score karenge.",
          )}
        </p>
        <div className="finder-trust">
          <span>
            <CheckCircle2 /> No account needed
          </span>
          <span>
            <SlidersHorizontal /> 6 quick steps
          </span>
          <span>
            <Sparkles /> Live catalog matching
          </span>
        </div>
      </div>

      {!done ? (
        <div className="finder-card">
          <div className="finder-progress">
            <span>
              {tr("STEP", "चरण", "STEP")} 0{step + 1} / 06
            </span>
            <span>{Math.round(((step + 1) / 6) * 100)}%</span>
            <div>
              <i style={{ width: `${((step + 1) / 6) * 100}%` }} />
            </div>
          </div>
          <div className="finder-question-kicker">
            {tr("TELL US ABOUT YOUR SLEEP", "आपकी पसंद समझते हैं", "Aapka comfort samajhte hain")}
          </div>
          <h2>{q.title}</h2>
          <p>{q.sub}</p>
          <div className="finder-options">
            {q.opts.map(([v, label]) => (
              <button
                type="button"
                aria-pressed={answers[q.key] === v}
                className={answers[q.key] === v ? "chosen" : ""}
                onClick={() => setAnswers((a) => ({ ...a, [q.key]: v }))}
                key={v}
              >
                {label}
                <span>{answers[q.key] === v ? "✓" : "↗"}</span>
              </button>
            ))}
          </div>
          <div className="finder-nav">
            {step > 0 ? (
              <button type="button" className="text-link" onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft size={16} /> Back
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="button button-dark"
              disabled={!answers[q.key]}
              onClick={() => (step === 5 ? setDone(true) : setStep((s) => s + 1))}
            >
              {step === 5 ? "See my shortlist" : "Continue"} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div className="finder-results">
          <CheckCircle2 size={36} />
          <div className="eyebrow">YOUR SHORTLIST</div>
          <h2>Top matches from our live catalog.</h2>
          <p>
            Ranked using all six of your answers—compare exact specs or build a custom mattress in
            the 3D Studio.
          </p>
          <div className="finder-answer-summary">
            {steps.map((s) => (
              <div key={s.key}>
                <small>{s.title}</small>
                <b>{answers[s.key] ? labelForAnswer(s.key, answers[s.key]) : "Skipped"}</b>
              </div>
            ))}
          </div>
          {error && (
            <div className="diy-alert diy-alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}
          {loading ? (
            <div className="product-grid">
              {[0, 1, 2].map((i) => (
                <div key={i} className="diy-skeleton" style={{ height: 390 }} />
              ))}
            </div>
          ) : recommended.length > 0 ? (
            <div className="product-grid">
              {recommended.map((p) => (
                <ProductCard key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3>No in-stock products available yet.</h3>
              <Link href="/studio" className="button button-dark">
                Build in 3D Studio
              </Link>
            </div>
          )}
          <div className="finder-result-actions">
            <button type="button" className="text-link" onClick={reset}>
              <RefreshCw size={15} /> Start again
            </button>
            <Link href="/shop" className="button button-dark">
              Explore full collection <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
