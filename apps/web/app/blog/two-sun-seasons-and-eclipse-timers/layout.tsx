import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="two-sun-seasons-and-eclipse-timers">
      {children}
    </BlogLayout>
  );
}
