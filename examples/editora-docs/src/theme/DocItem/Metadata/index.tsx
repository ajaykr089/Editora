/**
 * Replaces the theme's DocItem/Metadata (swizzled) to give each docs page a
 * search title, a fuller description, TechArticle structured data, and a
 * canonical URL for pages that duplicate another page. See src/seo/docSeo.ts.
 */
import React from "react";
import Head from "@docusaurus/Head";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { PageMetadata } from "@docusaurus/theme-common";
import { useDoc } from "@docusaurus/plugin-content-docs/client";
import { CANONICAL_PATHS, searchDescription, searchKeywords, searchTitle } from "../../../seo/docSeo";

const DEFAULT_IMAGE = "/img/editora-social-card.png";
const DEFAULT_IMAGE_ALT = "Editora, a free rich text editor for React and the web";

/** Front matter of our own, next to what Docusaurus defines. Preview pictures are 1200 x 630. */
type OwnFrontMatter = { image_alt?: string; published?: string };

export default function DocItemMetadata(): JSX.Element {
  const { metadata, frontMatter, assets } = useDoc();
  const { siteConfig } = useDocusaurusContext();
  const siteUrl = siteConfig.url;
  const title = searchTitle(metadata.title, metadata.permalink);
  const description = searchDescription(metadata.description, metadata.permalink);
  const keywords = searchKeywords(frontMatter.keywords, metadata.title, metadata.permalink);
  const canonicalPath = CANONICAL_PATHS[metadata.permalink];
  const url = `${siteUrl}${canonicalPath ?? metadata.permalink}`;

  const { image_alt: imageAlt, published } = frontMatter as OwnFrontMatter;
  const image = assets.image ?? frontMatter.image;
  const alt = image ? (imageAlt ?? metadata.title) : DEFAULT_IMAGE_ALT;
  const modified = metadata.lastUpdatedAt ? new Date(metadata.lastUpdatedAt).toISOString() : undefined;
  const organization = {
    "@type": "Organization",
    name: siteConfig.title,
    url: siteUrl,
    logo: { "@type": "ImageObject", url: `${siteUrl}/img/brand/editora_logo_blocks.svg` },
  };

  const article = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: metadata.title,
    description,
    url,
    inLanguage: "en",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    image: { "@type": "ImageObject", url: new URL(image ?? DEFAULT_IMAGE, siteUrl).href, width: 1200, height: 630 },
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: organization,
    keywords: keywords.join(", "),
    isPartOf: { "@type": "WebSite", name: `${siteConfig.title} Documentation`, url: siteUrl },
    about: { "@type": "SoftwareApplication", name: siteConfig.title, url: siteUrl },
    publisher: organization,
  };

  return (
    <>
      <PageMetadata
        title={title}
        description={description}
        keywords={keywords}
        image={image}
      />
      <Head>
        {canonicalPath && <link rel="canonical" href={url} />}
        {canonicalPath && <meta property="og:url" content={url} />}
        <meta property="og:type" content="article" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content={alt} />
        <meta name="twitter:image:alt" content={alt} />
        {published && <meta property="article:published_time" content={published} />}
        {modified && <meta property="article:modified_time" content={modified} />}
        <script type="application/ld+json">{JSON.stringify(article)}</script>
      </Head>
    </>
  );
}
