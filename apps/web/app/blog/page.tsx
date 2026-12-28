import Link from "next/link";
import Opener from "../../components/Opener";
import Section from "../../components/Section";
import BlogToy from "../../components/blog/BlogToy";
import EssayList from "../../components/blog/EssayList";
import { BLOG_POSTS, formatPostDate, trackSlug } from "../../lib/blog";
import { sampleEngine } from "../../lib/sample-chart";
import { pageMetadata } from "../../lib/seo";
import { SHADOW_START, shadowOnSlope } from "../../lib/slope-shadow";

export const metadata = pageMetadata({
  title: "Blog",
  description:
    "Essays on computing the sky, simulating worlds, reading historical sky records, and building software with AI agents, with figures you can operate.",
  path: "/blog",
});

const FEATURED = BLOG_POSTS.find((post) => post.featured) ?? BLOG_POSTS[0];

export default function BlogIndexPage() {
  return (
    <main>
      <div className="landing blog-index">
        <Opener
          layout="split"
          title="Blog"
          lead="Essays on computing the sky and building software with AI agents. In this one, a stick's shadow shows whether a photo was taken when and where it claims."
          actions={
            <>
              <Link href={`/blog/${FEATURED.slug}`} className="btn btn-primary">
                Read the shadow essay
              </Link>
              <a href="/blog/rss.xml">Follow by RSS</a>
            </>
          }
          figure={
            <BlogToy
              id="shadow-compass"
              caption="An upright stick in Chamonix at 15:00 UT on 21 June 2026, from above and from the side. Tilt the ground to see its shadow change length."
              spec={{ initial: shadowOnSlope(sampleEngine, SHADOW_START.slopeDeg, SHADOW_START.aspectDeg) }}
              instrumentHref="/instruments/field-verifier"
              instrumentLabel="Check a photo in Field Verifier"
            />
          }
        />
        <Section title="Essays">
          <EssayList
            essays={[...BLOG_POSTS]
              .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
              .map((post) => ({
                slug: post.slug,
                title: post.title,
                description: post.description,
                track: post.track,
                trackId: trackSlug(post.track),
                published: post.publishedAt,
                date: formatPostDate(post.publishedAt),
                minutes: post.readingMinutes,
              }))}
          />
        </Section>
      </div>
    </main>
  );
}
