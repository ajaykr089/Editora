import type * as React from "react";
import { ArrowRight, ArrowUpRight } from "../shell/icons";

type Link = { label: string; href: string };

type Props = {
  eyebrow: string;
  title: React.ReactNode;
  lede: string;
  phase: string;
  plan: string[];
  /** Where the same content lives today. */
  links: Link[];
};

/** Stand-in for a page that a later phase builds. It says what is coming and links to where it lives now. */
export function Placeholder({
  eyebrow,
  title,
  lede,
  phase,
  plan,
  links,
}: Props) {
  return (
    <div className="frame">
      <div className="page-head">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        <div className="actions">
          {links.map((link, i) => (
            <a
              key={link.href}
              className={`btn${i === 0 ? " primary" : ""}`}
              href={link.href}
            >
              {link.label}
              {link.href.startsWith("http") ? <ArrowUpRight /> : <ArrowRight />}
            </a>
          ))}
        </div>
      </div>
      <section className="soon" aria-labelledby="soon-title">
        <h2 id="soon-title">Being built in {phase}</h2>
        <ul>
          {plan.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
