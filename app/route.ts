import markup from '../ui.html?raw';
export function GET() {
 return new Response(markup, {headers:{
  'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-cache',
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://image.tmdb.org https://media.themoviedb.org data:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'",
 }});
}
