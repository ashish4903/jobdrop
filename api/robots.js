// /robots.txt: everything may be indexed except the admin page.
import { robots, siteUrlFrom } from './_lib/seo.js';

export function GET(request) {
  return new Response(robots(siteUrlFrom(request, process.env)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
