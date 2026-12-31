'use strict';
// Single-stroke symbols drawn for this project on a 24-unit grid.
const strokes={
 panel:'M3 4H21V20H3Z M9 4V20',
 plus:'M5 12H19 M12 5V19',
 write:'M12 5H4V20H19V13 M9 15L10 11L18 3L21 6L13 14Z M16 5L19 8',
 working:'M12 3A9 9 0 1 1 3 12 M4 8L5 7 M8 4L9 4 M12 8V13L16 15',
 inbox:'M3 14L7 5H17L21 14V20H3Z M3 14H9L10 16H14L15 14H21',
 tune:'M4 7H8 M12 7H20 M4 17H12 M16 17H20 M8 5H12V9H8Z M12 15H16V19H12Z',
 reset:'M4 5V11H10 M4 11A8 8 0 1 1 6 17',close:'M6 6L18 18 M6 18L18 6',
 check:'M4 12L10 18L20 6',down:'M5 9L12 16L19 9',right:'M9 5L16 12L9 19',
 left:'M15 5L8 12L15 19',back:'M4 12H21 M11 5L4 12L11 19',
 clock:'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3 M12 7V12L16 14',
 attach:'M19 9L10 18C6 22 0 16 5 11L13 3C17 -1 24 5 20 9L11 18 M8 14L16 6',
 up:'M12 20V4 M5 11L12 4L19 11',
 gallery:'M3 4H21V20H3Z M3 17L9 11L13 15L16 12L21 17 M15 8H16',
 zoom:'M10 3A7 7 0 1 0 10 17A7 7 0 1 0 10 3 M15 15L21 21 M7 10H13 M10 7V13',
 minus:'M4 12H20',compare:'M3 4H10V20H3Z M14 4H21V20H14Z',
 lock:'M5 10H19V21H5Z M8 10V7A4 4 0 0 1 16 7V10 M12 14V17',
 menu:'M3 6H21 M3 12H17 M3 18H21',table:'M3 4H21V20H3Z M3 9H21 M3 14H21 M9 4V20',
 web:'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3 M3 12H21 M12 3Q4 12 12 21Q20 12 12 3',
 laptop:'M5 5H19V16H5Z M2 19H22',done:'M4 12L10 18L20 6',
 paper:'M6 3H14L19 8V21H6Z M14 3V8H19 M10 12H15 M10 16H15',
 swap:'M7 9L12 4L17 9 M7 15L12 20L17 15',
 bot:'M5 8H19V19H5Z M12 8V4 M9 13V14 M15 13V14',
 chief:'M4 18H20 M5 15L4 7L9 11L12 5L15 11L20 7L19 15Z',
 robot:'M5 9H19V20H5Z M12 9V5 M10 4H14 M9 13V15 M15 13V15 M2 13V17 M22 13V17',
 code:'M8 6L3 12L8 18 M16 6L21 12L16 18 M13 5L11 19',
 game:'M7 7H17L21 18L16 15H8L3 18Z M8 10V13 M6 11H10 M15 11H16',
 design:'M4 20L6 13L16 3L21 8L11 18Z M14 5L19 10',
 copy:'M5 3H15L19 7V21H5Z M8 10H16 M8 14H16 M8 18H13'
};
const glyphs=Object.fromEntries(Object.entries(strokes).map(([name,d])=>[name,'<path d="'+d+'"/>']));
const icon=(name,size=20)=>`<svg aria-hidden="true" style="width:${size}px;height:${size}px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]||''}</svg>`;
const orca=`<svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34" fill="none">
<rect width="34" height="34" rx="10" fill="#275cd9"/>
<path d="M8 10H26V22H18L13 26V22H8Z" stroke="#fff" stroke-width="2.3" stroke-linejoin="round"/>
<path d="M13 16H21" stroke="#8cead9" stroke-width="2.5" stroke-linecap="round"/></svg>`;
