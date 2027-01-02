"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ProductCard from "@/components/ProductCard";
import { useApp } from "@/components/providers";
import { productsApi } from "@/lib/services";
import type { ProductDetail } from "@/lib/types";

const heroSlides = [
  {
    eyebrow: "THE SLEEP DESIGN LAB",
    line1: "Rest,",
    line2: "reimagined.",
    sub: "Premium, customizable mattresses designed for deeper, healthier sleep.",
    caption: "THE ART OF EVERYDAY REST",
    note: "Comfort begins with the right foundation.",
    image: "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1800&q=90",
  },
  {
    eyebrow: "MADE FOR YOUR KIND OF COMFORT",
    line1: "Find your",
    line2: "own kind of calm.",
    sub: "Thoughtful materials, considered support and a feel that belongs to you.",
    caption: "A QUIETER KIND OF LUXURY",
    note: "Small details. Better mornings.",
    image: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1800&q=90",
  },
  {
    eyebrow: "DESIGN YOUR WAY TO BETTER REST",
    line1: "Comfort,",
    line2: "made personal.",
    sub: "Build a mattress around your preferences and explore every layer in 3D.",
    caption: "YOUR COMFORT, YOUR WAY",
    note: "See the layers. Shape the feeling.",
    image: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1800&q=90",
  },
  {
    eyebrow: "SUPPORT THAT MOVES WITH YOU",
    line1: "Wake up",
    line2: "to more you.",
    sub: "Discover balanced support and pressure relief for the way you really sleep.",
    caption: "BETTER SUPPORT, BETTER DAYS",
    note: "Designed around your everyday.",
    image: "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1800&q=90",
  },
  {
    eyebrow: "A LITTLE MORE YOU-TIME",
    line1: "Make room",
    line2: "for better rest.",
    sub: "From the first layer to the final finish, make comfort your own.",
    caption: "THE PERSONAL COMFORT EDIT",
    note: "A better night starts here.",
    image: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?w=1800&q=90",
  },
];

export default function Home() {
  const { t, lang } = useApp();
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [sleepChoice, setSleepChoice] = useState("side");

  const [featured, setFeatured] = useState<ProductDetail[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState("");

  const current = heroSlides[slide];
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return;
    timer.current = setInterval(() => setSlide((v) => (v + 1) % heroSlides.length), 4000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [paused, reducedMotion]);

  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      setLoadingProducts(true);
      setProductsError("");
      try {
        const res = await productsApi.list({ featured: true, per_page: 3 }, { signal: ctrl.signal });
        if (res.items.length > 0) {
          setFeatured(res.items);
        } else {
          const fallback = await productsApi.list({ per_page: 3, sort: "newest" }, { signal: ctrl.signal });
          setFeatured(fallback.items);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setProductsError(err instanceof Error ? err.message : "Could not load mattresses.");
        }
      } finally {
        setLoadingProducts(false);
      }
    }
    void load();
    return () => ctrl.abort();
  }, []);

  const localized =
    lang === "hi"
      ? {
          title: [
            ["आराम,", "नई तरह से।"],
            ["अपना सुकून", "खुद खोजें।"],
            ["आराम को", "अपनी पसंद बनाएं।"],
            ["सुबह उठें", "और बेहतर।"],
            ["बेहतर नींद", "के लिए जगह बनाएं।"],
          ],
          sub: [
            "गहरी और बेहतर नींद के लिए प्रीमियम, कस्टमाइज़ेबल मैट्रेस।",
            "सोच-समझकर चुनी गई सामग्री और ऐसा आराम जो आपका लगे।",
            "अपनी पसंद के अनुसार मैट्रेस बनाएं और हर लेयर को 3D में देखें।",
            "आपकी नींद के तरीके के लिए संतुलित सपोर्ट और आराम।",
            "अपनी पसंद और ज़रूरत के अनुसार आराम चुनें।",
          ],
          cta: "मैट्रेस देखें",
          build: "अपना मैट्रेस बनाएं",
        }
      : lang === "hinglish"
        ? {
            title: [
              ["Rest ko", "reimagine karein."],
              ["Apna sukoon", "khud discover karein."],
              ["Comfort ko", "apni choice banayein."],
              ["Behtar subah", "ke liye uthein."],
              ["Better rest", "ke liye jagah banayein."],
            ],
            sub: [
              "Deep aur healthy sleep ke liye premium, customizable mattresses.",
              "Thoughtfully selected materials aur aisa feel jo aapka ho.",
              "Apni preference ke hisaab se mattress banayein aur layers ko 3D mein explore karein.",
              "Aapke sleep style ke liye balanced support aur pressure relief.",
              "Apni needs ke hisaab se comfort ko personal banayein.",
            ],
            cta: "Mattresses dekhein",
            build: "Apna mattress design karein",
          }
        : null;

  return (
    <>
      <section
        className="hero"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div className="hero-copy">
          <div className="eyebrow">
            <span /> {current.eyebrow} <i>NO. 0{slide + 1} / 05</i>
          </div>
          <h1>
            {localized ? localized.title[slide][0] : current.line1}
            <br />
            <em>{localized ? localized.title[slide][1] : current.line2}</em>
          </h1>
          <p>{localized ? localized.sub[slide] : current.sub}</p>
          <div className="hero-actions">
            <Link className="button button-dark" href="/shop">
              {localized ? localized.cta : t("explore")} <ArrowUpRight size={17} />
            </Link>
            <Link className="text-link" href="/studio">
              {localized ? localized.build : t("build")} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="hero-note hero-controls">
            <span>0{slide + 1} — 05</span>
            <small>{paused || reducedMotion ? "PAUSED" : "AUTO-EXPLORING"}</small>
            <div className="hero-progress">
              {heroSlides.map((s, i) => (
                <button
                  type="button"
                  key={s.image}
                  aria-label={`Go to slide ${i + 1}`}
                  className={slide === i ? "current" : ""}
                  onClick={() => setSlide(i)}
                />
              ))}
            </div>
            <div>
              <button
                type="button"
                aria-label={paused ? "Resume slideshow" : "Pause slideshow"}
                onClick={() => setPaused((v) => !v)}
              >
                {paused ? <Play size={14} /> : <Pause size={14} />}
              </button>
              <button
                type="button"
                aria-label="Previous slide"
                onClick={() => setSlide((v) => (v + heroSlides.length - 1) % heroSlides.length)}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={() => setSlide((v) => (v + 1) % heroSlides.length)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
        <div className="hero-image">
          <Image
            src={current.image}
            alt="Thoughtfully styled bedroom and mattress"
            fill
            priority
            sizes="(max-width:900px) 100vw, 58vw"
          />
          <div className="image-stamp">
            <span>D</span>
            <small>
              DIY
              <br />
              MATTRESS
            </small>
          </div>
          <div className="image-caption">
            <b>{current.caption}</b>
            <span>{current.note}</span>
          </div>
        </div>
        <div className="hero-vertical">DESIGNED AROUND THE WAY YOU REST</div>
      </section>

      <section className="promise-strip">
        <div>
          <span>01</span>
          <b>Explore the collection</b>
          <small>Live catalog from the store API</small>
        </div>
        <div>
          <span>02</span>
          <b>Know what&apos;s inside</b>
          <small>Discover materials and construction</small>
        </div>
        <div>
          <span>03</span>
          <b>Make it your own</b>
          <small>Personalise with live quotes in 3D Studio</small>
        </div>
      </section>

      <section className="section section-products">
        <div className="section-heading">
          <div>
            <div className="eyebrow">A CONSIDERED COLLECTION</div>
            <h2>
              Comfort has <em>many forms.</em>
            </h2>
            <p>Different bodies. Different routines. Find the feel that fits yours.</p>
          </div>
          <Link className="text-link" href="/shop">
            View all mattresses <ArrowUpRight size={16} />
          </Link>
        </div>

        {loadingProducts ? (
          <div className="product-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} className="diy-skeleton" style={{ height: 400 }} />
            ))}
          </div>
        ) : productsError ? (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{productsError}</span>
          </div>
        ) : featured.length > 0 ? (
          <div className="product-grid">
            {featured.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>No products published yet.</h3>
            <p>Add mattresses in the Admin Workspace to display them here.</p>
            <Link href="/workspace/admin" className="button button-dark">
              Open Admin Workspace
            </Link>
          </div>
        )}
      </section>

      <section className="finder-band">
        <div className="finder-visual">
          <Image
            src="https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1200&q=85"
            alt="Warm neutral bedroom"
            fill
            sizes="50vw"
          />
        </div>
        <div className="finder-content">
          <div className="eyebrow">A LITTLE HELP, A BETTER FIT</div>
          <h2>
            Not sure where
            <br />
            to <em>begin?</em>
          </h2>
          <p>
            Answer a few thoughtful questions about how you sleep. We&apos;ll help narrow down the
            options worth exploring.
          </p>
          <Link className="button button-light" href="/finder">
            Find your mattress <ArrowRight size={17} />
          </Link>
          <small>ABOUT 2 MINUTES · NO GUESSWORK</small>
        </div>
      </section>

      <section className="studio-teaser">
        <div className="studio-teaser-copy">
          <div className="eyebrow">YOUR SPACE, YOUR SIGNATURE</div>
          <h2>
            See what goes
            <br />
            <em>beneath the surface.</em>
          </h2>
          <p>
            Step into the 3D Studio. Choose dimensions, configure foam layers and fabrics, and get
            server-verified pricing before adding to your bag.
          </p>
          <Link className="button button-dark" href="/studio">
            Enter the 3D Studio <ArrowUpRight size={17} />
          </Link>
        </div>
        <div className="studio-teaser-art">
          <div className="layer layer-one">COMFORT QUILT</div>
          <div className="layer layer-two">SUPPORT FOAM</div>
          <div className="layer layer-three">CORE LAYER</div>
          <div className="layer-caption">
            A CLOSER LOOK AT COMFORT <span>↗</span>
          </div>
        </div>
      </section>

      <section className="home-discovery section">
        <div className="section-heading">
          <div>
            <div className="eyebrow">A BETTER WAY TO CHOOSE</div>
            <h2>
              More than a mattress.
              <br />
              <em>A more considered experience.</em>
            </h2>
            <p>Explore the details that make choosing your comfort easier.</p>
          </div>
        </div>
        <div className="discovery-grid">
          <Link href="/compare" className="discovery-card discovery-compare">
            <span>01 / DECIDE WITH CLARITY</span>
            <h3>
              Compare what
              <br />
              matters.
            </h3>
            <p>Put comfort, materials and dimensions side by side before you choose.</p>
            <b>
              Compare mattresses <ArrowUpRight />
            </b>
          </Link>
          <Link href="/finder" className="discovery-card discovery-finder">
            <span>02 / FIND YOUR FEEL</span>
            <h3>
              A little help.
              <br />
              <em>A better fit.</em>
            </h3>
            <p>Answer a few simple questions and discover options worth exploring.</p>
            <b>
              Take the comfort quiz <ArrowUpRight />
            </b>
          </Link>
          <Link href="/studio" className="discovery-card discovery-studio">
            <span>03 / MAKE IT YOURS</span>
            <h3>
              See beneath
              <br />
              the surface.
            </h3>
            <p>Explore the construction and personalise your mattress in 3D.</p>
            <b>
              Enter the 3D Studio <ArrowUpRight />
            </b>
          </Link>
        </div>
      </section>

      <section className="ai-concierge">
        <div className="ai-copy">
          <div className="eyebrow">
            <Sparkles size={14} /> YOUR PERSONAL COMFORT GUIDE
          </div>
          <h2>
            Not sure what
            <br />
            you need? <em>Let&apos;s find out.</em>
          </h2>
          <p>
            Tell us a little about your sleep and get a helpful starting point—not a hard sell.
          </p>
          <button
            type="button"
            className="button button-light"
            onClick={() => setAiOpen(!aiOpen)}
          >
            {aiOpen ? "Close comfort guide" : "Start my comfort match"} <ArrowRight size={16} />
          </button>
          <small>QUICK · SIMPLE · DESIGNED AROUND YOU</small>
        </div>
        <div className="ai-card">
          <div className="ai-card-top">
            <span>
              <Sparkles size={17} /> MATTRESS MATCH
            </span>
            <i>GUIDE</i>
          </div>
          {aiOpen ? (
            <>
              <h3>How do you usually sleep?</h3>
              <div className="sleep-choices">
                {[
                  ["side", "On my side"],
                  ["back", "On my back"],
                  ["stomach", "On my stomach"],
                  ["mixed", "A little of everything"],
                ].map(([v, l]) => (
                  <button
                    type="button"
                    key={v}
                    className={sleepChoice === v ? "selected" : ""}
                    onClick={() => setSleepChoice(v)}
                  >
                    {l}
                    {sleepChoice === v && <CheckCircle2 size={15} />}
                  </button>
                ))}
              </div>
              <p className="ai-result">
                {sleepChoice === "side"
                  ? "A pressure-relieving feel may be a useful place to start."
                  : sleepChoice === "back"
                    ? "Balanced support may be worth exploring first."
                    : sleepChoice === "stomach"
                      ? "A firmer, more supportive feel may suit your starting point."
                      : "A versatile, balanced feel may be a good first comparison."}
              </p>
              <Link className="text-link" href="/finder">
                Continue the full mattress finder <ArrowRight size={15} />
              </Link>
            </>
          ) : (
            <>
              <div className="ai-orb">
                <Sparkles size={32} />
              </div>
              <h3>A more personal way to choose.</h3>
              <p>One small question can make the search feel a lot simpler.</p>
              <button type="button" className="ai-start" onClick={() => setAiOpen(true)}>
                Let&apos;s begin <ArrowRight size={15} />
              </button>
            </>
          )}
        </div>
      </section>

      <section className="craft-section" id="about">
        <div className="craft-photo">
          <Image
            src="https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?w=1200&q=85"
            alt="Natural materials and calm bedroom details"
            fill
            sizes="50vw"
          />
        </div>
        <div className="craft-copy">
          <div className="eyebrow">THE THINKING BEHIND THE COMFORT</div>
          <h2>
            Good rest is
            <br />
            <em>never an accident.</em>
          </h2>
          <p>
            From the feel of the surface to the support beneath it, the right mattress is a
            collection of thoughtful decisions. Explore materials, understand the build and choose
            with confidence.
          </p>
          <div className="craft-points">
            <span>
              <b>01</b> Materials made visible
            </span>
            <span>
              <b>02</b> Details worth understanding
            </span>
            <span>
              <b>03</b> Choices that feel personal
            </span>
          </div>
          <Link className="text-link" href="/studio">
            Explore how it&apos;s built <ArrowUpRight size={16} />
          </Link>
        </div>
      </section>

      <section className="reviews-section section" id="reviews">
        <div className="section-heading">
          <div>
            <div className="eyebrow">OUR PROMISE</div>
            <h2>
              Built for <em>better rest.</em>
            </h2>
            <p>Transparent specifications, real materials, and end-to-end order tracking.</p>
          </div>
          <span className="review-note">DIY MATTRESS</span>
        </div>
        <div className="review-grid">
          <article>
            <div className="review-stars">01</div>
            <h3>Comfort should feel personal.</h3>
            <p>
              &ldquo;The right mattress is the one that fits your routine, your space and the way
              you like to rest.&rdquo;
            </p>
            <small>THE DIY MATTRESS PROMISE</small>
          </article>
          <article>
            <div className="review-stars">02</div>
            <h3>See every detail before you decide.</h3>
            <p>
              Explore the construction, compare options and inspect exact specs before placing an
              order.
            </p>
            <small>TRANSPARENT CONSTRUCTION</small>
          </article>
          <article>
            <div className="review-stars">03</div>
            <h3>Your order journey, all in one place.</h3>
            <p>From confirmation through dispatch and delivery, follow every status update live.</p>
            <small>LIVE ORDER TRACKING</small>
          </article>
        </div>
      </section>

      <section className="contact-band" id="contact">
        <div>
          <div className="eyebrow">NEED A HAND?</div>
          <h2>
            Questions before
            <br />
            <em>you settle in?</em>
          </h2>
          <p>Reach out to our team for help with sizing, layers, or your existing order.</p>
        </div>
        <div className="contact-actions">
          <a href="mailto:diymattress1@gmail.com" className="button button-light">
            Email our team <MessageCircle size={16} />
          </a>
          <Link href="/orders" className="contact-track">
            Already ordered? Track your order <ArrowUpRight size={15} />
          </Link>
        </div>
      </section>

      <section className="service-row">
        <div>
          <Truck />
          <b>Delivery updates</b>
          <small>Follow your order journey</small>
        </div>
        <div>
          <ShieldCheck />
          <b>Thoughtful support</b>
          <small>Help when you need it</small>
        </div>
        <div>
          <RefreshCw />
          <b>Clear policies</b>
          <small>Know what to expect</small>
        </div>
        <div>
          <Star />
          <b>Customer first</b>
          <small>Designed around your needs</small>
        </div>
      </section>
    </>
  );
}
