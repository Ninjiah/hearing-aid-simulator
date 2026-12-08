/* Living room illustration for the Simulator (viewBox 0 0 800 500). Pure markup: ui/sim.js wires it up.
   Clickable things carry data-src (sound source) or data-abs (acoustic item); state is shown with classes on the <svg>:
   on-<id> for running sources and absorbers present, ha (listener wears hearing aids), away (talker turned away),
   talk1..talk4 (voice level), bark/ring (event playing). */
window.ROOM_SVG = window.ROOM_SVG || {};
window.ROOM_SVG.vardagsrum = `
<svg viewBox="0 0 800 500" class="roomsvg" role="group" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="rvNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16213b"/><stop offset="1" stop-color="#34466e"/></linearGradient>
  <radialGradient id="rvLamp" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffd59a" stop-opacity=".22"/><stop offset="1" stop-color="#ffd59a" stop-opacity="0"/></radialGradient>
  <linearGradient id="rvNews" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d4f9c"/><stop offset="1" stop-color="#0f2b5a"/></linearGradient>
  <linearGradient id="rvSport" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a6a8f"/><stop offset=".35" stop-color="#2f8a4a"/><stop offset="1" stop-color="#1f6b37"/></linearGradient>
  <pattern id="rvRug" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#a9563f"/><path d="M0 11h22M11 0v22" stroke="#c0704f" stroke-width="2"/></pattern>
</defs>

<!-- ceiling + acoustic panels -->
<rect x="0" y="0" width="800" height="30" fill="#3d4555"/>
<g class="abs" data-abs="panels" tabindex="0" role="button">
  <rect class="hit" x="120" y="0" width="560" height="40"/>
  <g class="ghost">${[0, 1, 2, 3].map(i => `<rect x="${150 + i * 130}" y="6" width="110" height="16" rx="3"/>`).join('')}</g>
  <g class="item">${[0, 1, 2, 3].map(i => `<rect x="${150 + i * 130}" y="6" width="110" height="16" rx="3" fill="#d9d2c3"/><path d="M${158 + i * 130} 14h94" stroke="#c4bba9" stroke-width="2" stroke-dasharray="3 5"/>`).join('')}</g>
</g>

<!-- back wall -->
<rect x="0" y="30" width="800" height="292" fill="#57617a"/>
<rect x="0" y="30" width="800" height="292" fill="url(#rvLamp)"/>
<!-- pictures -->
<rect x="470" y="62" width="58" height="44" rx="3" fill="#3c3f4a"/><rect x="475" y="67" width="48" height="34" fill="#d98c5f"/><path d="M475 101l16-16 10 9 9-7 13 14z" fill="#7a4e3a"/>
<rect x="545" y="56" width="70" height="52" rx="3" fill="#3c3f4a"/><rect x="550" y="61" width="60" height="42" fill="#8fb4c9"/><circle cx="592" cy="74" r="6" fill="#f4e3a1"/><path d="M550 103l20-18 14 10 10-6 16 14z" fill="#4c7a63"/>

<!-- window: click = open window, traffic outside -->
<g class="src" data-src="traffic" tabindex="0" role="button">
  <rect class="hit" x="36" y="60" width="180" height="205"/>
  <rect x="50" y="70" width="152" height="182" rx="3" fill="#d6dbe2"/>
  <rect x="58" y="78" width="136" height="166" fill="url(#rvNight)"/>
  <path d="M58 244v-44h14v-22h18v30h12v-48h20v40h14v-26h16v34h12v-14h16v50z" fill="#0f1729"/>
  <g fill="#ffd77a"><rect x="94" y="174" width="3" height="4"/><rect x="108" y="160" width="3" height="4"/><rect x="113" y="180" width="3" height="4"/><rect x="143" y="196" width="3" height="4"/><rect x="161" y="206" width="3" height="4"/></g>
  <circle cx="170" cy="100" r="9" fill="#f1ecd2"/>
  <g class="pane-r"><rect x="126" y="78" width="68" height="166" fill="none" stroke="#d6dbe2" stroke-width="6"/></g>
  <rect x="123" y="78" width="6" height="166" fill="#d6dbe2"/>
  <g class="openwin"><path d="M194 78l28 12v146l-28 8z" fill="#c4cad3" stroke="#d6dbe2" stroke-width="3"/><path d="M196 82l22 10v140l-22 6z" fill="#2c3b5d" opacity=".8"/>
    <path class="cars" d="M62 236h40M118 238h30M156 235h34" stroke="#ffcf6b" stroke-width="3" stroke-linecap="round"/></g>
  <rect x="42" y="250" width="168" height="9" rx="2" fill="#c9ced6"/>
</g>
<!-- curtains -->
<g class="abs" data-abs="curtains" tabindex="0" role="button">
  <rect class="hit" x="14" y="56" width="40" height="210"/><rect class="hit" x="200" y="56" width="40" height="210"/>
  <path d="M24 62h206" stroke="#2c3240" stroke-width="5" stroke-linecap="round"/>
  <g class="ghost"><path d="M28 66h40v196H24z"/><path d="M186 66h40l-4 196h-40z"/></g>
  <g class="item">
    <path d="M28 66h42c-2 60 4 130 -2 196H22c6-70 2-130 6-196z" fill="#a4495a"/>
    <path d="M38 70c-2 60 2 120-4 190M52 70c2 60-2 120 2 190" stroke="#8a3a4a" stroke-width="3" fill="none"/>
    <path d="M184 66h42c4 66 0 126 6 196h-46c-6-66 0-136-2-196z" fill="#a4495a"/>
    <path d="M198 70c2 60-2 120 4 190M212 70c-2 60 2 120-2 190" stroke="#8a3a4a" stroke-width="3" fill="none"/>
  </g>
</g>

<!-- bookshelf (acoustic item = the books) with the radio -->
<g class="abs" data-abs="shelf" tabindex="0" role="button">
  <rect class="hit" x="246" y="92" width="118" height="232"/>
  <rect x="250" y="96" width="110" height="224" rx="3" fill="#6d4b36"/>
  <rect x="257" y="103" width="96" height="210" fill="#4f3527"/>
  <path d="M257 152h96M257 207h96M257 262h96" stroke="#6d4b36" stroke-width="6"/>
  <g class="ghost"><rect x="260" y="112" width="88" height="36"/><rect x="260" y="222" width="88" height="36"/><rect x="260" y="270" width="88" height="40"/></g>
  <g class="item">
    <g><rect x="261" y="114" width="9" height="35" fill="#d0a24a"/><rect x="271" y="118" width="8" height="31" fill="#4f7fb0"/><rect x="280" y="112" width="11" height="37" fill="#b9524a"/><rect x="292" y="120" width="7" height="29" fill="#e2dccb"/><rect x="300" y="116" width="10" height="33" fill="#3f8a6e"/><path d="M314 149l6-33 9 2-6 31z" fill="#8a5fa8"/><rect x="333" y="122" width="16" height="27" fill="#c9773c"/></g>
    <g><rect x="261" y="224" width="12" height="35" fill="#3f8a6e"/><rect x="274" y="228" width="8" height="31" fill="#e2dccb"/><rect x="283" y="222" width="10" height="37" fill="#4f7fb0"/><rect x="294" y="230" width="9" height="29" fill="#d0a24a"/><rect x="304" y="226" width="12" height="33" fill="#b9524a"/><rect x="318" y="236" width="30" height="23" rx="3" fill="#8b6a55"/></g>
    <g><rect x="262" y="279" width="10" height="35" fill="#b9524a"/><rect x="273" y="282" width="10" height="32" fill="#d0a24a"/><rect x="284" y="277" width="8" height="37" fill="#4f7fb0"/><rect x="293" y="284" width="12" height="30" fill="#3f8a6e"/><rect x="307" y="292" width="40" height="22" rx="2" fill="#e2dccb"/><rect x="309" y="286" width="36" height="6" rx="2" fill="#c9773c"/></g>
  </g>
</g>
<g class="src" data-src="radio" tabindex="0" role="button">
  <rect class="hit" x="252" y="150" width="106" height="58"/>
  <path d="M318 182l18-24" stroke="#c8ccd4" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="264" y="178" width="72" height="27" rx="6" fill="#c9603e"/>
  <circle cx="282" cy="191.5" r="8" fill="#7a3826"/><circle cx="282" cy="191.5" r="3" fill="#a24c33"/>
  <rect x="298" y="185" width="30" height="5" rx="2" fill="#f2d7b0"/><rect class="led" x="298" y="194" width="12" height="4" rx="2" fill="#5a2a1b"/>
</g>

<!-- floor fan -->
<g class="src" data-src="fan" tabindex="0" role="button">
  <rect class="hit" x="358" y="180" width="70" height="150"/>
  <path d="M392 252v70" stroke="#c8ccd4" stroke-width="5"/>
  <ellipse cx="392" cy="324" rx="24" ry="6" fill="#9aa1ad"/>
  <g class="fanhead">
    <circle cx="392" cy="226" r="31" fill="#2c3240" stroke="#c8ccd4" stroke-width="3"/>
    <g class="blades"><path d="M392 226c-4-16 2-24 8-24s4 14-8 24zM392 226c16-4 24 2 24 8s-14 4-24-8zM392 226c4 16-2 24-8 24s-4-14 8-24zM392 226c-16 4-24-2-24-8s14-4 24 8z" fill="#8db7ff"/></g>
    <circle cx="392" cy="226" r="5" fill="#c8ccd4"/>
    <path d="M364 226h56M392 198v56M372 206l40 40M412 206l-40 40" stroke="#c8ccd4" stroke-width="1" opacity=".5"/>
  </g>
  <g class="windlines"><path d="M352 214c-30-4-60 6-92 20M350 232c-36 0-70 14-100 34M356 250c-30 6-56 20-80 40" stroke="#dfe9ff" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="14 10"/></g>
</g>

<!-- TV bench, TV, games console -->
<rect x="420" y="264" width="240" height="52" rx="4" fill="#383d49"/><rect x="430" y="272" width="104" height="36" rx="3" fill="#2f333e"/><path d="M432 316v8M648 316v8" stroke="#2a2e38" stroke-width="5"/>
<g class="src" data-src="tv" tabindex="0" role="button">
  <rect class="hit" x="438" y="128" width="206" height="140"/>
  <rect x="534" y="252" width="12" height="12" fill="#22262f"/><rect x="510" y="260" width="60" height="5" rx="2" fill="#22262f"/>
  <rect x="444" y="138" width="192" height="116" rx="5" fill="#101319"/>
  <rect class="scr-off" x="450" y="144" width="180" height="104" fill="#1b202a"/>
  <g class="scr-news"><rect x="450" y="144" width="180" height="104" fill="url(#rvNews)"/><circle cx="540" cy="186" r="15" fill="#e8c4a0"/><path d="M512 248c2-30 14-42 28-42s26 12 28 42z" fill="#24324d"/><path d="M526 182c2-14 26-14 28 0-6-6-22-6-28 0z" fill="#3a2a22"/><rect x="450" y="228" width="180" height="14" fill="#c8102e"/><rect x="456" y="232" width="70" height="6" rx="2" fill="#fff"/></g>
  <g class="scr-sport"><rect x="450" y="144" width="180" height="104" fill="url(#rvSport)"/><path d="M450 200h180M540 182v66" stroke="#d6f0d6" stroke-width="1.5" opacity=".7"/><circle cx="540" cy="214" r="14" fill="none" stroke="#d6f0d6" stroke-width="1.5" opacity=".7"/><circle cx="510" cy="222" r="4" fill="#f4f4f4"/><g fill="#e0383e"><circle cx="488" cy="208" r="4"/><circle cx="572" cy="226" r="4"/></g><g fill="#f2d04a"><circle cx="520" cy="196" r="4"/><circle cx="596" cy="210" r="4"/></g><rect x="456" y="150" width="46" height="12" rx="2" fill="rgba(0,0,0,.5)"/><text x="479" y="159.5" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">2 - 1</text></g>
</g>
<g class="src" data-src="console" tabindex="0" role="button">
  <rect class="hit" x="426" y="266" width="112" height="46"/>
  <rect x="446" y="284" width="64" height="20" rx="4" fill="#e9eaee"/><rect x="446" y="292" width="64" height="3" fill="#c9ccd3"/><circle class="led" cx="456" cy="299" r="2.5" fill="#8a8f99"/>
</g>

<!-- floor -->
<polygon points="0,322 800,322 800,500 0,500" fill="#86664b"/>
<path d="M0 352h800M0 388h800M0 428h800M0 472h800" stroke="#7a5b42" stroke-width="2"/>
<path d="M120 322l-10 30M330 352l-8 36M520 322l6 30M690 388l10 40M250 428l-8 44M600 472l4 28M80 388l-6 40" stroke="#7a5b42" stroke-width="2"/>
<rect x="0" y="316" width="800" height="8" fill="#434b5d"/>

<!-- upright vacuum cleaner in the corner -->
<g class="src" data-src="vacuum" tabindex="0" role="button">
  <rect class="hit" x="712" y="150" width="88" height="190"/>
  <g class="vac">
    <path d="M770 170l-12 132" stroke="#c8ccd4" stroke-width="5" stroke-linecap="round"/><path d="M762 166h18" stroke="#2c3240" stroke-width="8" stroke-linecap="round"/>
    <rect x="748" y="230" width="30" height="62" rx="12" fill="#e0574a"/><rect x="754" y="240" width="18" height="26" rx="6" fill="#f2a097"/>
    <path d="M738 316h42l4 12h-50z" fill="#2c3240"/><rect x="748" y="292" width="20" height="26" fill="#c9473b"/>
  </g>
</g>

<!-- rug -->
<g class="abs" data-abs="rug" tabindex="0" role="button">
  <ellipse class="hit" cx="440" cy="432" rx="262" ry="60"/>
  <ellipse class="ghost" cx="440" cy="432" rx="250" ry="50"/>
  <g class="item"><ellipse cx="440" cy="432" rx="250" ry="50" fill="url(#rvRug)"/><ellipse cx="440" cy="432" rx="226" ry="40" fill="none" stroke="#e2b07a" stroke-width="3"/><ellipse cx="440" cy="432" rx="200" ry="32" fill="none" stroke="#7d3b2b" stroke-width="2"/></g>
</g>

<!-- coffee table with the phone -->
<path d="M352 400v34M490 400v34" stroke="#5a3d2c" stroke-width="6"/>
<rect x="336" y="390" width="170" height="12" rx="4" fill="#6d4b36"/>
<rect x="360" y="380" width="22" height="10" rx="2" fill="#e2dccb"/><rect x="386" y="376" width="10" height="14" rx="3" fill="#8db7ff" opacity=".8"/>
<g class="src" data-src="phone" tabindex="0" role="button">
  <rect class="hit" x="428" y="356" width="70" height="40"/>
  <rect x="446" y="382" width="34" height="9" rx="3" fill="#1c1f26"/><rect class="screen" x="449" y="384" width="28" height="5" rx="2" fill="#3a404d"/>
</g>

<!-- robot vacuum -->
<g class="src" data-src="robot" tabindex="0" role="button">
  <rect class="hit" x="270" y="446" width="130" height="50"/>
  <g class="robo"><ellipse cx="330" cy="478" rx="34" ry="11" fill="#22262f"/><ellipse cx="330" cy="472" rx="34" ry="11" fill="#e9eaee"/><ellipse cx="330" cy="470" rx="12" ry="4" fill="#c9ccd3"/><circle class="led" cx="345" cy="470" r="2" fill="#8a8f99"/></g>
</g>

<!-- dog on the rug -->
<g class="src" data-src="dog" tabindex="0" role="button">
  <rect class="hit" x="508" y="404" width="120" height="76"/>
  <g class="dog">
    <path d="M612 452c14-2 20-12 18-20" stroke="#a8764a" stroke-width="6" fill="none" stroke-linecap="round" class="tail"/>
    <ellipse cx="578" cy="458" rx="40" ry="16" fill="#c48a56"/>
    <ellipse cx="560" cy="470" rx="14" ry="5" fill="#a8764a"/><ellipse cx="600" cy="471" rx="14" ry="5" fill="#a8764a"/>
    <g class="doghead"><ellipse cx="538" cy="444" rx="17" ry="14" fill="#c48a56"/><ellipse cx="524" cy="450" rx="9" ry="6" fill="#d9a776"/><circle cx="518" cy="447" r="3" fill="#2a1f18"/><circle cx="535" cy="439" r="2.2" fill="#2a1f18"/><path d="M546 432c8-2 12 6 9 18-6-2-10-8-9-18z" fill="#8a5c36"/><path class="mouth" d="M518 454q6 6 12 1" stroke="#2a1f18" stroke-width="2" fill="none"/></g>
  </g>
</g>

<!-- sofa with the listener -->
<g class="listener" aria-hidden="true" pointer-events="none">
  <rect x="18" y="318" width="290" height="82" rx="22" fill="#2f7a75"/>
  <rect x="34" y="384" width="258" height="44" rx="12" fill="#2a6d68"/>
  <rect x="6" y="350" width="44" height="88" rx="16" fill="#34867f"/><rect x="276" y="350" width="44" height="88" rx="16" fill="#34867f"/>
  <path d="M30 438v12M296 438v12" stroke="#1f2a33" stroke-width="6"/>
  <rect x="62" y="344" width="62" height="42" rx="10" fill="#e0b250" transform="rotate(-8 93 365)"/>
  <!-- person -->
  <path d="M198 392c-8-40 4-62 30-64s40 18 38 64z" fill="#4c6fae"/>
  <path d="M236 388h52c10 0 14 8 12 16l-4 32h-14l2-26h-48z" fill="#34425e"/>
  <path d="M296 436h14v8h-20z" fill="#2a1f18"/>
  <path d="M228 356c16 10 32 14 48 10" stroke="#4c6fae" stroke-width="12" stroke-linecap="round" fill="none"/>
  <circle cx="278" cy="364" r="6" fill="#e3b48c"/>
  <rect x="222" y="300" width="14" height="22" fill="#e3b48c"/>
  <g class="lhead"><circle cx="232" cy="290" r="24" fill="#e3b48c"/><path d="M254 290l7 5-6 2z" fill="#e3b48c"/><path d="M210 282c0-20 14-30 28-28 12 1 20 10 22 18-10-4-20-4-28 2-6 4-8 12-6 20-6 0-12-4-16-12z" fill="#b8b4ad"/>
    <circle cx="248" cy="286" r="2.4" fill="#2a1f18"/><path d="M246 302q6 3 10 0" stroke="#8a4f3a" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M222 288c-6-2-8 6-6 10s6 6 8 2" fill="#d79f78" stroke="#c18765" stroke-width="1.5"/></g>
  <g class="ha"><path d="M214 280c-6 2-9 10-7 18 1 4 5 6 8 4l3-18c0-3-2-5-4-4z" fill="#8db7ff" stroke="#fff" stroke-width="1.5"/><path d="M216 280c4-4 10-2 10 4" stroke="#fff" stroke-width="1.5" fill="none"/><circle cx="210" cy="292" r="16" fill="none" stroke="#8db7ff" stroke-width="2" class="harings"/></g>
</g>

<!-- armchair with the talker -->
<g class="talker" aria-hidden="true" pointer-events="none">
  <rect x="592" y="322" width="150" height="92" rx="24" fill="#c9973b"/>
  <rect x="604" y="398" width="128" height="44" rx="12" fill="#b6862f"/>
  <rect x="580" y="356" width="38" height="92" rx="14" fill="#d3a24a"/><rect x="718" y="356" width="38" height="92" rx="14" fill="#d3a24a"/>
  <path d="M598 448v12M738 448v12" stroke="#1f2a33" stroke-width="6"/>
  <path d="M640 398c-4-42 6-64 32-66s38 22 34 66z" fill="#7a4f8f"/>
  <path d="M648 392h-50c-10 0-14 8-12 16l4 30h14l-2-24h46z" fill="#3a3f4b"/>
  <path d="M582 438h-14v8h20z" fill="#2a1f18"/>
  <path d="M656 360c-14 8-30 12-44 8" stroke="#7a4f8f" stroke-width="12" stroke-linecap="round" fill="none" class="tarm"/>
  <circle cx="610" cy="366" r="6" fill="#b57a54"/>
  <rect x="664" y="304" width="14" height="22" fill="#b57a54"/>
  <g class="thead toward"><circle cx="670" cy="292" r="24" fill="#b57a54"/><path d="M648 292l-7 5 6 2z" fill="#b57a54"/><path d="M692 284c0-20-14-30-28-28-14 1-22 10-24 18 10-4 22-4 30 2 6 4 8 12 6 22 8-2 14-6 16-14z" fill="#2b2020"/><circle cx="654" cy="288" r="2.4" fill="#1d1512"/><path class="tmouth" d="M650 302q6 4 11 0" stroke="#6e3a2a" stroke-width="2" fill="#6e3a2a" stroke-linecap="round"/></g>
  <g class="thead awayh"><circle cx="670" cy="292" r="24" fill="#b57a54"/><path d="M692 292l7 5-6 2z" fill="#b57a54"/><path d="M648 284c0-20 14-30 28-28 14 1 22 10 24 18-10-4-22-4-30 2-6 4-8 12-6 22-8-2-14-6-16-14z" fill="#2b2020"/><circle cx="686" cy="288" r="2.4" fill="#1d1512"/><path class="tmouth" d="M679 302q6 4 11 0" stroke="#6e3a2a" stroke-width="2" fill="#6e3a2a" stroke-linecap="round"/></g>
  <g class="speech toward"><path class="s1" d="M632 290q-6 8 0 16"/><path class="s2" d="M622 284q-10 14 0 28"/><path class="s3" d="M612 278q-14 20 0 40"/><path class="s4" d="M602 272q-18 26 0 52"/></g>
  <g class="speech awayh"><path class="s1" d="M708 290q6 8 0 16"/><path class="s2" d="M718 284q10 14 0 28"/><path class="s3" d="M728 278q14 20 0 40"/><path class="s4" d="M738 272q18 26 0 52"/></g>
</g>

<!-- sound wave markers on running sources -->
<g class="waves" aria-hidden="true" pointer-events="none">
  ${[['tv', 540, 126], ['radio', 300, 168], ['fan', 432, 200], ['vacuum', 724, 200], ['robot', 372, 452], ['dog', 506, 424], ['console', 516, 288], ['traffic', 126, 66], ['phone', 486, 372]].map(([id, x, y]) =>
    `<g class="wv wv-${id}" transform="translate(${x} ${y})${id === 'tv' || id === 'traffic' ? ' rotate(-90)' : id === 'dog' || id === 'robot' ? ' scale(-1 1)' : ''}"><path d="M0 -8q6 8 0 16"/><path d="M7 -14q10 14 0 28"/><path d="M14 -20q14 20 0 40"/></g>`).join('')}
</g>
</svg>`;
