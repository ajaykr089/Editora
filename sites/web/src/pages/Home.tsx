import { docs } from "../data/site";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight } from "../shell/icons";
import { HeroEditor } from "../home/HeroEditor";
import { Showcase } from "../home/Showcase";
import {
  Closing,
  Ecosystem,
  Faq,
  ForAI,
  Learn,
  Presets,
  Proof,
} from "../home/sections";
import "../home/home.css";

export default function Home() {
  return (
    <div className="frame home">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <a className="announce" href="/react-native/">
            <b>New</b> Editor and UI kit for React Native <ArrowRight />
          </a>
          <h1 id="home-title">
            A rich text editor and UI kit you can{" "}
            <mark className="sweep">see working</mark> before you install it.
          </h1>
          <p className="lede">
            A framework-agnostic editor with 60 plugins, including comments,
            track changes and Word and PDF export that other editors charge for,
            and more than 150 React components built on the same tokens. MIT
            licensed: no license key, no editor-load limits.
          </p>
          <div className="actions">
            <a
              className="btn primary"
              href={docs("getting-started/installation")}
            >
              Get started <ArrowRight />
            </a>
            <a className="btn" href="/components/">
              Browse components
            </a>
          </div>
          <CopyCommand command="npm i @editora/react @editora/plugins @editora/themes" />
        </div>
        <HeroEditor />
      </section>

      <Proof />
      <Showcase />
      <Presets />
      <Ecosystem />
      <Learn />
      <ForAI />
      <Faq />
      <Closing />
    </div>
  );
}
