// Hand-drawn letterforms shared by the lab, favicon and SVG print.
export const insignia = `<g fill="#ffce45">
    <path d="M0 35 17 5h9L9 35Z"/>
    <path d="M14 35 31 5h9L23 35Z"/>
    <path fill="#78dbcb" d="m32 25 5-9 11 19H38Z"/>
  </g>`
export const lettering = `<g transform="translate(58 9)" fill-rule="evenodd">
    <path d="M0 22 8 0h7l8 22h-6l-1.4-4.4H7.3L6 22ZM8.7 13h5.5L11.5 5Z"/>
    <path d="M25 22V0h17v5H31v4h9v5h-9v8Z"/>
    <path d="M44 0h19v5h-6.5v17h-6V5H44Z"/>
    <path d="M66 0h17v5H72v3.5h9v4.6h-9V17h11v5H66Z"/>
    <path d="M86 0h15l4 4v8l-4 3 5 7h-7l-4.4-6.5H92V22h-6ZM92 5v6h6l1-1V6l-1-1Z"/>
    <path d="M109 22V0h7l5 10 5-10h7v22h-5.5V9L122 19h-2l-5.5-10v13Z"/>
    <path d="M135 22l8-22h7l8 22h-6l-1.4-4.4h-8.3L141 22ZM143.7 13h5.5l-2.7-8Z"/>
    <path d="M155 0h19v5h-6.5v17h-6V5H155Z"/>
    <path d="M177 0h6v8h7V0h6v22h-6v-9h-7v9h-6Z"/>
  </g>`

export function wordmark(icon = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon ? 48 : 254} 40" fill="#f2f1e8" role="img" aria-label="Aftermath">
  ${insignia}${icon ? '' : '\n  ' + lettering}
</svg>`
}
