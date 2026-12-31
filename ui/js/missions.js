// Quantum UI: Missions (Home > Missions): who hands out contracts, the factions behind them and what each offers.
// One of several classic scripts sharing one global scope; index.html loads them in order.
// Every top-level name here starts with "mi" so it can't clash with the other scripts.
"use strict";
// The list of employers comes from Quantum's own game data (contracts_data.json), or the Star Citizen Wiki's
// mission list until that's on this PC. A faction's overview (headquarters, leadership, reputation ranks) is
// looked up on the wiki when you open it. A contract opens in place: its briefing, then where it's offered.
S.mi=S.mi||{data:null,loading:null,q:"",law:"",type:"",sel:null,open:null,fac:{},page:{}};
const miN=x=>Number(x).toLocaleString();
const miPay=(a,b,cur)=>a==null&&b==null?"":`${a!=null&&b!=null&&a!==b?`${miN(a)}–${miN(b)}`:miN(b??a)} ${cur&&cur!=="UEC"?cur:"aUEC"}`;
const miKey=e=>e.name.toLowerCase();
// An employer's logo: its own (Covalex, Hurston Dynamics, Crusader Security…), else its faction's, from the Star
// Citizen Wiki (looked up once, the misses asked about again after a month); its initials until one is found
// Employers the wiki has no logo for get one for the kind of work they give: bounties the self-destruct
// icon, local contractors the crew icon, delivery and hauling the hauler, protection and security the shield
const MI_KIND_ICON={
  bounty:"data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0idXRmLTgiPz4KPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHhtbDpzcGFjZT0icHJlc2VydmUiIGlkPSJMYXllcl8xIiB4PSIwIiB5PSIwIiBzdHlsZT0iZW5hYmxlLWJhY2tncm91bmQ6bmV3IDAgMCA1MCA1MCIgdmVyc2lvbj0iMS4xIiB2aWV3Qm94PSIwIDAgNTAgNTAiPgoJPHBhdGggZD0ibTQzIDMyLjEtOC4zIDUuNC02LjEtMi42LjEtNS40IDEyLjUtMi45IDIuMS0uNy0xLjEtNi44LTEuMy0uMSAxLjYtMTAtLjEtMS40Yy0yLjYtMi44LTUuNS01LjEtOC40LTZDMzAuMS4zIDI1IDAgMjUgMHMtNS4xLjMtOC45IDEuNmMtMi45LjktNS43IDMuMi04LjQgNkw3LjYgOWwxLjYgMTAtMS41LjEtMSA2LjggMiAuOCAxMi41IDIuOS4xIDUuNC02LjEgMi42TDcgMzIuMmwtMS40IDQuOSA2LjEgNi44IDQgMS4xIDMgNC45aDEyLjZsMy00LjkgNC0xLjEgNi4xLTYuOC0xLjQtNXpNMjguNCA0M2gtNi45bC0uOC0xLjggMi4zLTMuOWg0bDIuMyAzLjktLjkgMS44eiIvPgo8L3N2Zz4K",
  hauler:"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGZpbGw9Im5vbmUiIHZpZXdCb3g9IjAgMCAxNiAxNiI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMSAxMC40OTVjMC0uMjguMTk1LS4zOTMuNDM2LS4yNTNsMS44MjMgMS4wNjFjLjI0LjE0LjQzNi40OC40MzYuNzZ2Mi4xMjNjMCAuMjgtLjE5NS4zOTQtLjQzNi4yNTRsLTEuODIzLTEuMDYxQS45Ny45NyAwIDAgMSAxIDEyLjYxOHptNi0uMjUzYy4yNDEtLjE0LjQzNi0uMDI3LjQzNi4yNTN2Mi4xMjNjMCAuMjgtLjE5NS42Mi0uNDM1Ljc2TDUuMTc3IDE0LjQ0Yy0uMjQuMTQtLjQzNS4wMjctLjQzNS0uMjU0di0yLjEyMmMwLS4yOC4xOTUtLjYyLjQzNS0uNzZ6bTEuNTY0LjI1M2MwLS4yOC4xOTUtLjM5My40MzUtLjI1M2wxLjgyNCAxLjA2MWMuMjQuMTQuNDM1LjQ4LjQzNS43NnYyLjEyM2MwIC4yOC0uMTk1LjM5NC0uNDM1LjI1NGwtMS44MjQtMS4wNjFhLjk3Ljk3IDAgMCAxLS40MzYtLjc2MXptNi0uMjUzYy4yNC0uMTQuNDM2LS4wMjcuNDM2LjI1M3YyLjEyM2EuOTcuOTcgMCAwIDEtLjQzNi43NmwtMS44MjMgMS4wNjJjLS4yNC4xNC0uNDM2LjAyNy0uNDM2LS4yNTR2LTIuMTIyYzAtLjI4LjE5NS0uNjIuNDM2LS43NnptLTEwLjc4OC0yLjNhMS4wNSAxLjA1IDAgMCAxIC44ODkgMGwxLjg1OS45OTdjLjI0NS4xMzEuMjQ1LjM0NCAwIC40NzZsLTEuODYuOTk2YTEuMDUgMS4wNSAwIDAgMS0uODg4IDBsLTEuODU5LS45OTZjLS4yNDUtLjEzMi0uMjQ1LS4zNDUgMC0uNDc2em03LjU2NCAwYTEuMDUgMS4wNSAwIDAgMSAuODg4IDBsMS44Ni45OTdjLjI0NS4xMzEuMjQ1LjM0NCAwIC40NzZsLTEuODYuOTk2YTEuMDUgMS4wNSAwIDAgMS0uODg4IDBsLTEuODYtLjk5NmMtLjI0NS0uMTMyLS4yNDUtLjM0NSAwLS40NzZ6bS02LjUxMy0zLjc5YzAtLjI4LjE5NS0uMzk0LjQzNS0uMjU0TDcuMDg2IDQuOTZjLjI0LjE0LjQzNi40ODEuNDM2Ljc2MXYyLjEyM2MwIC4yOC0uMTk1LjM5My0uNDM2LjI1M0w1LjI2MiA3LjAzNWEuOTcuOTcgMCAwIDEtLjQzNS0uNzZ6bTYuMDAxLS4yNTRjLjI0LS4xNC40MzUtLjAyNi40MzUuMjU0djIuMTIyYzAgLjI4LS4xOTUuNjIxLS40MzUuNzYxTDkuMDA0IDguMDk2Yy0uMjQuMTQtLjQzNi4wMjctLjQzNi0uMjUzVjUuNzJjMC0uMjguMTk1LS42Mi40MzYtLjc2ek03LjYwMyAxLjU5OWExLjA1IDEuMDUgMCAwIDEgLjg4OCAwbDEuODYuOTk2Yy4yNDUuMTMyLjI0NS4zNDUgMCAuNDc2bC0xLjg2Ljk5N2ExLjA1IDEuMDUgMCAwIDEtLjg4OCAwbC0xLjg2LS45OTdjLS4yNDUtLjEzMS0uMjQ1LS4zNDQgMC0uNDc2eiIvPjwvc3ZnPg==",
  shield:"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGZpbGw9Im5vbmUiIHZpZXdCb3g9IjAgMCAxNiAxNiI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNMTMuNDc0IDEyLjA2MmEuMy4zIDAgMCAxLS4yMDUtLjA3N2MtLjE4LS4xMjgtLjIzLS4zNTctLjEwMy0uNTM3YTYuMiA2LjIgMCAwIDAgMS4wNDctMy40NzUgNi4yIDYuMiAwIDAgMC0xLjA0Ny0zLjQ3NWMtLjEyNy0uMTgtLjA3Ny0uNDEuMTAzLS41MzdzLjQxLS4wNzguNTM3LjEwMmE2Ljk0IDYuOTQgMCAwIDEgMS4xNzcgMy44ODVjMCAxLjQwNi0uNDEgMi43Ni0xLjE3NyAzLjg4NC0uMTAyLjE4LS4yMDUuMjMtLjMzMi4yM20tMTAuOTkzIDBhLjM3LjM3IDAgMCAxLS4zMDctLjE1MkE2LjkgNi45IDAgMCAxIDEgOC4wMjNjMC0xLjQwNy40MS0yLjc2MSAxLjE3Ny0zLjg4NS4xMjctLjE4LjM1Ny0uMjA1LjUzNy0uMTAzLjE4LjEyOC4yMy4zNTguMTAyLjUzOC0uNzE0Ljk5Ni0xLjA3NCAyLjE3My0xLjA3NCAzLjQ1IDAgMS4yNzYuMzU3IDIuNDUzIDEuMDQ3IDMuNDc0LjEyNy4xOC4wNzcuNDEtLjEwMy41MzgtLjA1IDAtLjEyNy4wMjQtLjIwNS4wMjR6bTkuMTc2LTkuMTc2YS4zLjMgMCAwIDEtLjIwNS0uMDc3Yy0yLjAxOC0xLjM4LTQuOTA2LTEuMzgtNi45MjcgMC0uMTguMTI3LS40MS4wNzctLjUzNy0uMTAzcy0uMDc4LS40MS4xMDItLjUzN0M2LjM2Ni42MSA5LjU4Ni42MSAxMS44NiAyLjE3Yy4xOC4xMjguMjMuMzU3LjEwMi41MzdhLjM0LjM0IDAgMCAxLS4zMDcuMTh6TTcuOTc4IDE1YTYuOSA2LjkgMCAwIDEtMy44ODUtMS4xNzdjLS4xOC0uMTI3LS4yMy0uMzU3LS4xMDMtLjUzNy4xMjgtLjE4LjM1OC0uMjMuNTM4LS4xMDIgMi4wMTggMS4zNzkgNC45MDYgMS4zNzkgNi45MjcgMCAuMTgtLjEyOC40MS0uMDc4LjUzNy4xMDJzLjA3OC40MS0uMTAyLjUzN0E3LjAzIDcuMDMgMCAwIDEgNy45OCAxNXptMi43MzUtOS41MDhMOC4yNiA0LjQ3bC0uMjgyLS4xMjctLjI4My4xMjctMi40NTMgMS4wMjItLjQ2LjE4djIuMzI2YzAgMS4yNTEuNjE1IDIuNDAzIDEuNjM3IDMuMDkybDEuMTQ5Ljc2Ny40MS4yODMuNDEtLjI4MyAxLjEyMy0uNzY3YTMuNzIgMy43MiAwIDAgMCAxLjYzNy0zLjA5MlY1LjY3MnptLS4yODIgMi41MDZjMCAuOTk2LS40ODUgMS45MTYtMS4zMyAyLjQ3OGwtMS4xMjQuNzY3VjUuMTM1bDIuNDU0IDEuMDIxeiIvPjwvc3ZnPg==",
  exploration:"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGZpbGw9Im5vbmUiIHZpZXdCb3g9IjAgMCAxNiAxNiI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNOC40MTYgMy45N1YxYy4zNy4wNTguNzc3LjI1NiAxLjEzMi41NTUuNTY3LjQ3OCAxLjAxNiAxLjExMSAxLjQxNCAxLjk5Ni4wNTMuMTE2LjEuMjMzLjE1MS4zNTlsLjAyNS4wNnptNC4yNTQgMy42MzMtLjAzNC0uMzg3Yy0uMDMtLjM1NC0uMDU4LS42OS0uMTA3LTEuMDI4LS4wNS0uMzQ1LS4xMjQtLjY5Mi0uMTk2LTEuMDI4LS4wMjctLjEyLS4wNDgtLjIyNC0uMDc0LS4zNDZoMS45NzJjLjAxOCAwIC4wNS4wMjMuMDYuMDQ0LjQ1Ni45MTYuNjg4IDEuNzk5LjcwOSAyLjY5OXEwIC4wMzctLjAwMi4wNDZsLS4wMzcuMDAzYy0uNDI4LS4wMDMtMi4yOS0uMDAzLTIuMjktLjAwM3ptLS4zNCAzLjIzM2MuMDczLS4zMzYuMTQ3LS42ODMuMTk3LTEuMDI3LjA1MS0uMzQuMDgtLjY3NC4xMDctMS4wMjhsLjAzNC0uMzg3czEuODYyIDAgMi4yODYtLjAwNHEuMDMzLS4wMDEuMDQuMDA0YzAgLjAwNy4wMDQuMDE5LjAwMi4wNDYtLjAyLjktLjI1MiAxLjc4My0uNzA5IDIuNjk5YS4xNC4xNCAwIDAgMS0uMDYzLjA1M2MtLjU5My4wMDctMS45NzIuMDA5LTEuOTcyLjAwOXEuMDM2LS4xODMuMDc3LS4zNjN6bS0xLjE5MiAxLjE5Mi0uMDI1LjA2cS0uMDczLjE4NS0uMTUuMzZjLS40Ljg4NC0uODQ4IDEuNTE3LTEuNDE1IDEuOTk1LS4zNTUuMjk5LS43NjIuNDk3LTEuMTMyLjU1NXYtMi45N3ptLjMxNy0uOWMtLjAyLjA3NC0uMTIuMDczLS4xMi4wNzMtLjc4OS0uMDA2LTIuODg4IDAtMi45MTcgMC0uMDA3LS4wMjMtLjAwNy0yLjc5Mi0uMDA3LTIuNzkyaDMuNDIyYy0uMDUxIDEuMDgzLS4xNjkgMS45NDgtLjM3OCAyLjcybS0zLjAzNC02LjMxczIuMTI3LjAwNCAyLjkxNyAwYy4wOCAwIC4wOTYuMDExLjExNy4wODguMjEuNzcuMzI3IDEuNjA0LjM3NyAyLjY4NmgtMy40MmwuMDA3LTIuNzY4em0zLjY1NC0uODQzYy0uMDc2IDAtLjA5MS0uMDEtLjExMy0uMDg1LS4xODctLjY0LS41MDgtMS4yNjQtLjk4Mi0xLjkxMi0uMTM0LS4xODItLjI3OC0uMzYtLjQxNi0uNTM0IDEuMjg4LjUwNiAyLjM0NiAxLjMzNSAzLjIyIDIuNTI4em0tMS41MTEgMTAuNTgxYy4xMzgtLjE3My4yODItLjM1Mi40MTYtLjUzNC40NzMtLjY0OC43OTUtMS4yNzIuOTgyLTEuOTEyLjAyMS0uMDczLjAzNi0uMDguMTEzLS4wOGgxLjcwOWMtLjg3NCAxLjE5Mi0xLjkzMiAyLjAyMi0zLjIyIDIuNTI2bS0yLjk4LTIuNTI2VjE1Yy0uMzctLjA1OC0uNzc3LS4yNTctMS4xMzItLjU1NS0uNTY3LS40NzgtMS4wMTYtMS4xMTEtMS40MTQtMS45OTZhMTAgMTAgMCAwIDEtLjE1MS0uMzU5bC0uMDI1LS4wNnpNNC44NjIgMy45NzJsLjAyNS0uMDZxLjA3NC0uMTg1LjE1LS4zNmMuNC0uODg0Ljg0OC0xLjUxNyAxLjQxNS0xLjk5NS4zNTUtLjI5OS43NjItLjQ5NyAxLjEzMi0uNTU1djIuOTd6bS0uMzE3LjkzNGMuMDItLjA3NS4wMzctLjA4OS4xMTQtLjA4OWgyLjkycy4wMDkgMCAuMDA5LjAwN3YyLjc2OEg0LjE2NmMuMDUtMS4wODIuMTY4LTEuOTE1LjM3Ny0yLjY4NnptLjEyIDYuMjk1Yy0uMDc4IDAtLjA5Ni0uMDEzLS4xMTUtLjA4OS0uMjA5LS43NzEtLjMzMi0xLjYyLS4zODMtMi43MDRINy41OXYyLjc3NXMtLjAwMy4wMTgtLjAxNy4wMTh6bS4zNTQtOS4yMjNjLS40NzQuNjQ4LS43OTUgMS4yNzItLjk4MyAxLjkxMi0uMDIxLjA3My0uMDM3LjA4NS0uMTEyLjA4NWgtLjAwNmwtMS43MDQtLjAwM2MuODc0LTEuMTkzIDEuOTMyLTIuMDIyIDMuMjItMi41MjgtLjEzOC4xNzMtLjI4Mi4zNTItLjQxNS41MzRtLTEuMSAxMC4wNDdoLjAwNWMuMDc1IDAgLjA5LjAxLjExMi4wODMuMTg4LjY0LjUwOSAxLjI2NS45ODMgMS45MTIuMTMzLjE4Mi4yNzcuMzYuNDE1LjUzNC0xLjI4OC0uNTA2LTIuMzQ2LTEuMzM1LTMuMjItMi41MjdsMS43MDQtLjAwNHpNMS4wMDQgNy41OXEtLjAwMS4wMDEtLjAwMy0uMDA0YzAtLjAwNy0uMDAyLS4wMDQgMC0uMDI4LjAyLS45LjI1Mi0xLjc4My43MDktMi43LjAxLS4wMi4wMjYtLjA0NC4wNjMtLjA0NGgxLjk2OWwtLjA3NC4zNDdjLS4wNzIuMzM2LS4xNDYuNjgzLS4xOTYgMS4wMjgtLjA1MS4zNC0uMDguNjc0LS4xMDcgMS4wMjctLjAxMS4xMjgtLjAyMy4yNC0uMDM2LjM3bC0yLjMyMy4wMDR6bS0uMDAxLjgwNHMuMDE3LS4wMDMuMDM2LS4wMDNsMi4yOS4wMDNjLjAwNi4yNTUuMDkyIDEuMDc2LjE0IDEuNDE1LjA1Mi4zNDMuMTI1LjY5Mi4xOTcgMS4wMjhsLjA3OC4zNjMtMS45NzUtLjAxYy0uMDIyIDAtLjA1LS4wMzEtLjA2MS0uMDUyLS40NTYtLjkxNi0uNjg4LTEuOC0uNzA5LTIuN3EwLS4wMzUuMDAyLS4wNDV6Ii8+PC9zdmc+",
  crew:"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGZpbGw9Im5vbmUiIHZpZXdCb3g9IjAgMCAxNiAxNiI+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBkPSJNOC4wMzcgNy4yNjljLTEuMTYzIDAtMi4xMDYtLjk1Ni0yLjEwNi0yLjEzNUM1LjkzIDMuOTU2IDYuODc0IDMgOC4wMzcgM3MyLjEwNi45NTYgMi4xMDYgMi4xMzRjMCAxLjE4LS45NDMgMi4xMzUtMi4xMDYgMi4xMzVtLTMuNTIxIDUuMzk2Yy4wMjEuMTkuMTguMzM1LjM3LjMzNWg2LjI3OGMuMTkgMCAuMzQ5LS4xNDQuMzctLjMzNWwuMjE0LTEuOTN2LS42NjVhLjc2Ljc2IDAgMCAwLS40MTItLjY3NWwtMS43NDMtLjg4M2EuNC40IDAgMCAwLS4xNjctLjA0SDYuNjI0YS40LjQgMCAwIDAtLjE2Ny4wNGwtMS43NDMuODgzYS43Ni43NiAwIDAgMC0uNDEyLjY3NXYuNjY2ek0yLjU2NSAxMC4wN2MwLS44MTguMzkxLTEuNTc2IDEuMDM0LTIuMDQ0aC0xcS0uMDYxIDAtLjExNS4wMjhsLTEuMi42MDhBLjUyLjUyIDAgMCAwIDEgOS4xMjd2LjQ1OGwuMTQ3IDEuMzI4YS4yNi4yNiAwIDAgMCAuMjU1LjIzMUgyLjZsLS4wMzQtMS4wNzRabTEuNjI4LTQuOTM2cTAtLjM2LjA2My0uNzAxYTEuNCAxLjQgMCAwIDAtLjY4NS0uMTc0Yy0uOCAwLTEuNDUuNjU4LTEuNDUgMS40N3MuNjUgMS40NyAxLjQ1IDEuNDdjLjM4MyAwIC43MzItLjE1MS45OTEtLjM5N2EzLjkgMy45IDAgMCAxLS4zNjktMS42NjhtNy42ODcgMGMwIC42MTEtLjEzOSAxLjE5LS4zODYgMS43MDQuMjU1LjIyNC41ODcuMzYuOTUuMzZhMS40NiAxLjQ2IDAgMCAwIDEuNDUtMS40NyAxLjQ2IDEuNDYgMCAwIDAtMS40NS0xLjQ2OWMtLjIyNiAwLS40NC4wNTMtLjYzMS4xNDdxLjA2Ni4zNTUuMDY3LjcyOG0xLjU3MSA2LjAxaDEuMTQ3Yy4xMyAwIC4yNC0uMS4yNTUtLjIzTDE1IDkuNTg0di0uNDU4YS41Mi41MiAwIDAgMC0uMjgzLS40NjVsLTEuMi0uNjA4YS4yNS4yNSAwIDAgMC0uMTE1LS4wMjhoLS45NTFhMi41MyAyLjUzIDAgMCAxIDEuMDM1IDIuMDQ0bC0uMDM1IDEuMDc0WiIvPjwvc3ZnPg=="};
// Named people who give contracts, by the icon that fits their work
const MI_PERSON_ICON=[[/tecia\s*pacheco/i,"bounty"],[/clov[iu]s\s*darneely/i,"exploration"],[/miles\s*eckhart/i,"shield"],[/jo\s*jangl?es/i,"shield"],[/bount/i,"bounty"],[/^microtech\b/i,"shield"],[/how\s*to\s*play/i,"exploration"]];
function miKindIcon(e){ const n=e.name.toLowerCase(), t=(e.types||[]).map(x=>String(x).toLowerCase()), top=t[0]||"";
  if(/^local contractors$/.test(n)) return MI_KIND_ICON.crew;
  if(/bount/.test(n)||/bount/.test(top)) return MI_KIND_ICON.bounty;
  const deliv=x=>/deliver|haul|courier|cargo|freight|transport/.test(x), prot=x=>/protect|secur|defen|escort|guard|patrol/.test(x);
  if(deliv(top)) return MI_KIND_ICON.hauler; if(prot(top)||prot(n)) return MI_KIND_ICON.shield;
  if(t.some(deliv)||deliv(n)) return MI_KIND_ICON.hauler; if(t.some(prot)) return MI_KIND_ICON.shield;
  if(t.some(x=>/bount/.test(x))) return MI_KIND_ICON.bounty;
  return /contractor/.test(n)?MI_KIND_ICON.crew:null; }
const miLogo=e=>{ const who=MI_PERSON_ICON.find(([rx])=>rx.test(e.name)); return who?MI_KIND_ICON[who[1]]:miLogo0(e); };
const miLogo0=e=>(/bount/i.test(e.name)?MI_KIND_ICON.bounty:null)||makerLogo(e.name)||(e.faction?makerLogo(e.faction):null)||miKindIcon(e);
const miInit=e=>esc((e.name.match(/[A-Z0-9]/g)||[e.name[0]]).slice(0,2).join(""));
const miLaw=e=>e.unlawful&&!e.lawful?"bad":e.unlawful?"mix":"";
const miSmallLogo=e=>/hurston dynamics/i.test(`${e.name} ${e.faction||""}`);       // a thin wordmark: drawn larger
const miIcon=(e,big)=>{ const u=miLogo(e);
  return u?`<span class="ic logo${big?" big":""}${miSmallLogo(e)?" x3":""}" title="${esc(e.faction&&e.faction!==e.name?`${e.name} · ${e.faction}`:e.name)}"><i class="brand-ic" style="-webkit-mask-image:url('${u}');mask-image:url('${u}')" aria-hidden="true"></i></span>`
    :`<span class="ic ${miLaw(e)}${big?" big":""}">${miInit(e)}</span>`; };
async function miLogos(){ const d=S.mi.data; if(!d?.ok||S.mi.logosAsked) return; S.mi.logosAsked=true;
  if(!S.brands||Object.keys(S.brands).length<=Object.keys(LOCAL_BRANDS).length){ S.mi.logosAsked=false; loadBrands(()=>miLogos()); if(S.brands===undefined) return; S.mi.logosAsked=true; }
  const seen=new Set(), want=[];
  for(const e of d.employers) for(const n of [e.name,e.faction]){ if(!n||/^(local contractors|bounty issuers|unknown employer)$/i.test(n)) continue;
    const k=n.toLowerCase(); if(seen.has(k)||makerLogo(n)) continue; seen.add(k); want.push({name:n.replace(/ bounties$/i,""),code:""}); }
  for(let k=0;k<want.length;k+=25){ let r; try{ r=await api().maker_logos(want.slice(k,k+25)); }catch(_){ r=null; }
    const got=r?.logos||{}; if(Object.keys(got).length){ S.brands={...(S.brands||{}),...got}; if(S.tab==="missions"){ miRenderList(); miRender(); } } } }
// The wiki's rank names are the game's keys ("Delivery_Rank3", "Delivery_NotEligible"): shown readably
const miRankName=n=>{ const s=String(n); let m=s.match(/^(?:[A-Za-z]+_)?Rank_?(\d+)$/i); if(m) return `Rank ${m[1]}`;
  if(/NotEligible$/i.test(s)) return "Not eligible"; return s.replace(/_/g," "); };

function miLoad(){ if(S.mi.loading) return S.mi.loading;
  return S.mi.loading=api().missions_index().then(r=>{ S.mi.data=r; return r; })
    .catch(()=>{ S.mi.data={ok:false,error:"Couldn't load the missions"}; }).finally(()=>{ S.mi.loading=null; }); }

async function openMissions(){
  if(!S.rep) miRepLoad().then(()=>{ if(S.tab==="missions") miRender(); });
  if(!S.mi.data){ $("mi-panel").innerHTML=qLoader("Gathering every employer and their contracts…"); await miLoad(); if(S.tab!=="missions") return; }
  miFilters(); miRenderList(); miRender(); miLogos(); }

// The kinds of work, as a player thinks of them: each takes in several of the game's own types ("Hauling - Stellar",
// "Hauling - Planetary", "Delivery"). An employer shows under every kind it hires for, with that kind's own numbers.
const MI_GROUPS=[["haul","Hauling and delivery","hauler",/haul|deliver|courier|cargo/i],["bounty","Bounty hunting","bounty",/bounty/i],["merc","Mercenary work","mercenary",/mercen|combat|patrol|defen[cs]e/i],
  ["salv","Salvage and mining","salvager",/salvag|mining|ore\b|refuel/i],["look","Investigation and search","mix",/investig|search|rescue|missing/i],["else","Other work","mix",/./]];
const miGroupOf=t=>MI_GROUPS.find(g=>g[3].test(t||"Other"))[0];
const miTypeHit=(t,want)=>want.startsWith("g:")?miGroupOf(t)===want.slice(2):(t||"Other")===want;
const miTypeName=w=>w.startsWith("g:")?MI_GROUPS.find(g=>g[0]===w.slice(2))[1]:w;
const miTop=L=>{ let v=null; for(const m of L){ const p=m.reward_max??m.reward; if(p!=null&&(!m.currency||m.currency==="UEC")&&(v==null||p>v)) v=p; } return v; };
// The employers that match the search and filters, the ones you track first
function miShown(){ const d=S.mi.data; if(!d?.ok) return [];
  const q=S.mi.q.trim().toLowerCase(), F=S.mi.empF||"all", T=new Set((S.rep?.tracked||[]).map(t=>t.faction.toLowerCase())), mine=e=>T.has((e.faction||e.name).toLowerCase()), so=S.mi.sort||"count";
  return d.employers.filter(e=>(F==="all"||(F==="lawful"?e.lawful:F==="unlawful"?e.unlawful:mine(e)))
    &&(!S.mi.type||e.missions.some(m=>miTypeHit(m.type,S.mi.type)))
    &&(!q||`${e.name} ${e.faction||""} ${e.types.join(" ")}`.toLowerCase().includes(q)||e.missions.some(m=>m.title.toLowerCase().includes(q))))
    .sort((a,b)=>mine(b)-mine(a)||(so==="name"?0:so==="pay"?(b.reward[1]||0)-(a.reward[1]||0):b.count-a.count)||a.name.localeCompare(b.name,undefined,{sensitivity:"base"})); }

function miFilters(){ const d=S.mi.data, sel=$("mi-type"); if(!d?.ok||!sel||sel.dataset.done) return; sel.dataset.done=1;
  const types=[...new Set(d.employers.flatMap(e=>e.missions.map(m=>m.type||"Other")))].sort();
  sel.innerHTML=`<option value="">Any</option>${MI_GROUPS.map(([k,n])=>{ const T=types.filter(t=>miGroupOf(t)===k); return T.length?`<optgroup label="${n}"><option value="g:${k}">${n}${T.length>1?" (all)":""}</option>${T.length>1?T.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join(""):""}</optgroup>`:""; }).join("")}`; }

// The bar over the page: which employers show (their count is on the tab)
function miRenderList(){ const d=S.mi.data, B=$("mi-chips"); if(!B||!d?.ok) return; $("c-missions").textContent=d.employers.length;
  const F=S.mi.empF||"all"; B.innerHTML=[["all","All"],["lawful","Lawful"],["unlawful","Unlawful"],["mine","I'm tracking"]].map(([k,t])=>`<button type="button" class="fchip" data-miempf="${k}" aria-pressed="${F===k}">${t}</button>`).join(""); }
const miBack=()=>{ if(!S.mi.sel) return; S.mi.sel=null; S.mi.open=null; };          // a filter used on an employer's page goes back to the list

function miRender(){ const P=$("mi-panel"), d=S.mi.data; if(!P||!d) return;
  colsSync();
  if(!d.ok){ P.innerHTML=`<div class="empty" style="margin-top:60px"><strong>Couldn't load the missions</strong>${esc(d.error||"")}<br><br><button class="btn small" data-miretry="1">Try again</button></div>`; return; }
  const e=d.employers.find(x=>miKey(x)===S.mi.sel);
  if(!e) return miOverview(P,d);
  const fname=e.faction||e.name, fac=S.mi.fac[fname];
  if(fac===undefined){ S.mi.fac[fname]=null; api().faction_info(fname).then(r=>{ S.mi.fac[fname]=r.ok?(r.found?r.faction:false):{error:r.error};
    if(S.tab==="missions"&&S.mi.sel===miKey(e)) miRender(); }).catch(()=>{ S.mi.fac[fname]={error:"Couldn't look it up"}; }); }
  const byType={}; for(const m of e.missions) (byType[m.type||"Other"]=byType[m.type||"Other"]||[]).push(m);
  const about=fac===null||fac===undefined?`<div class="muted" style="font-size:13px;padding:8px 0">Looking up ${esc(fname)} on the Star Citizen Wiki…</div>`
    :fac===false?`<div class="muted" style="font-size:13px;padding:8px 0">The Star Citizen Wiki has no page on ${esc(fname)} yet.</div>`
    :fac.error?`<div class="muted" style="font-size:13px;padding:8px 0">${esc(fac.error)} <a class="mi-link" data-mifretry="${esc(fname)}">Try again</a></div>`
    :`${fac.overview?.length?`<div class="mi-kv">${fac.overview.map(([k,v])=>`<span>${esc(k)}</span><b>${esc(v)}</b>`).join("")}</div>`:""}
      ${fac.description?`<p class="gr-desc mi-text" style="margin:10px 0 4px">${esc(fac.description)}</p>`:""}`;
  const tracks=miTracks(fac);
  const ranks=tracks.length?`<div class="vd-sec" style="grid-column:1/-1"><div class="mk-h">Reputation ranks</div><div class="mi-tracks">${tracks.map(t=>`<div class="mi-track"><div class="mi-track-h">${esc(t.name)}</div>
      <table class="mi-rt"><thead><tr><th>Level</th><th>Rank</th><th>Rep needed</th><th>Perk</th></tr></thead><tbody>${t.ranks.map(([n,x,perk,lv])=>`<tr><td>${esc(String(lv))}</td><td><b>${esc(n)}</b></td><td>${x==null?"–":x<0?"Hostile":miN(x)}</td><td>${esc(perk||"–")}</td></tr>`).join("")}</tbody></table></div>`).join("")}</div></div>`:"";
  const logo=miLogo(e), tab=S.mi.etab||"contracts";
  const T=miRepTracked(fname), log=miRepLog(fname);
  const trackHtml=T.slice(0,2).map(t=>{ const [ci,ni]=miRepRank(t.ranks,t.total), cur=t.ranks[ci], nx=ni>=0?t.ranks[ni]:null;
    const pct=nx&&cur?.[1]!=null?Math.max(0,Math.min(100,Math.round((t.total-cur[1])/(nx[1]-cur[1])*100))):100;
    return `<div class="mi-htrack"><span class="k">${esc(t.scope||"Your rank")}</span><b>${esc(cur?.[0]||"")}</b><span class="obk-meter"><i style="width:${pct}%"></i></span><small>${nx?`${pct}% to ${esc(nx[0])}`:"Top rank"}</small></div>`; }).join("");
  const tabs=[["contracts",`Contracts · ${e.count}`],["ranks","Ranks &amp; perks"],["history",`Your history${log.length?` · ${new Set(log.map(x=>x.id)).size}`:""}`],["about","About"]];
  let body="";
  if(tab==="contracts"){ const f=S.mi.cf||"all", sort=S.mi.csort||"pay";
    let L=e.missions.map(m=>({m,can:miCanTake(e,m)}));
    if(f==="can") L=L.filter(x=>x.can===true); else if(f!=="all") L=L.filter(x=>(x.m.type||"Other")===f);
    L.sort(sort==="rep"?(a,b)=>(b.m.rep||0)-(a.m.rep||0):sort==="rank"?(a,b)=>(+a.m.rank||0)-(+b.m.rank||0):(a,b)=>((b.m.reward_max||b.m.reward||0)-(a.m.reward_max||a.m.reward||0)));
    body=`<div class="mi-filt">${[["all","All"],...(T.length?[["can","You can take now"]]:[]),...Object.keys(byType).map(t=>[t,t])].map(([k,t])=>`<button class="fchip" data-micf="${esc(k)}" aria-pressed="${f===k}">${esc(t)}</button>`).join("")}
        <label class="mi-sort">Sort by <select class="field" data-micsort="1">${[["pay","Pay, high to low"],["rep","Rep per contract"],["rank","Rank needed"]].map(([k,t])=>`<option value="${k}" ${sort===k?"selected":""}>${t}</option>`).join("")}</select></label></div>
      <div class="mi-tbl"><div class="mi-tr h"><span>Contract</span><span>Type</span><span>Rank needed</span><span>Pays</span><span>Rep</span><span>For you</span></div>
        ${L.map(({m,can})=>{ const id=`${miKey(e)}|${m.code||m.ref||m.title}`, op=S.mi.open===id;
          return `<div class="mi-trw${op?" open":""}"><button class="mi-tr" data-mitoggle="${esc(id)}"><span class="c"><b>${esc(m.title)}</b>${m.lawful===false?`<small class="bad">Unlawful</small>`:""}</span><span>${esc(m.type||"Other")}</span>
            <span>${esc(miNeedName(e,m)||"–")}</span><span class="num">${m.buy_in&&!m.reward?`<span class="down" title="What the salvage rights cost you up front">Costs ${miN(m.buy_in)}</span>`:esc(miPay(m.reward,m.reward_max,m.currency)||"–")}</span><span class="num up">${m.rep?`+${miN(m.rep)}`:"–"}</span>
            <span>${can===true?`<em class="ok">✓ You can take it</em>`:can===false?`<em class="lock">Locked · rank up first</em>`:T.length?`<em class="muted">Not stated</em>`:`<em class="muted">Set your rank</em>`}</span></button>
            ${op?`<div class="b">${m.desc?`<p class="mi-text">${esc(m.desc)}</p>`:""}${m.cargo?.length?`<div class="muted" style="font-size:12.5px;margin:4px 0">Cargo: ${esc(m.cargo.join(", "))}</div>`:""}<div>${miPageHtml(id,!!m.desc)}</div></div>`:""}</div>`; }).join("")||`<div class="mi-dempty">${f==="can"?"None you can take with the ranks you've set.":"No contracts here."}</div>`}</div>`; }
  else if(tab==="ranks") body=`${ranks||`<div class="mi-dempty">${fac===null||fac===undefined?"Looking up the ranks…":"The Star Citizen Wiki doesn't list ranks for this faction."}</div>`}${miRepCard(fname,fac)}`;
  else if(tab==="history") body=miRepCard(fname,fac);
  else body=`<div class="vd-sec"><div class="mk-h">About ${esc(fname)}</div>${about}</div>`;
  P.innerHTML=`<div class="row" style="margin-bottom:16px"><button class="btn" data-miall="1">← All employers</button></div><div class="ogx-card mi-top"><div class="mi-head${logo?` has-logo${miSmallLogo(e)?" x3":""}`:""}">${logo?"":`<div class="ic big ${miLaw(e)}">${miInit(e)}</div>`}
      <div style="min-width:0;flex:1"><h2>${esc(e.name)}</h2><div class="sub">${esc([e.faction&&e.faction.toLowerCase()!==e.name.toLowerCase().replace(/ bounties$/,"")?e.faction:"Employer",e.unlawful&&!e.lawful?"Unlawful":e.unlawful?"Lawful and unlawful":"Lawful",...e.types.slice(0,3),`${e.count} contracts`].join(" · "))}</div>
        ${e.note?`<div class="muted mi-note">${esc(e.note)}</div>`:""}</div>
      ${trackHtml?`<div class="mi-htracks">${trackHtml}</div>`:`<button class="btn small primary" data-mitrack="1">Track my rank</button>`}
      <div class="mi-head-r">${fac?.url?`<button class="btn ghost small" data-ext="${esc(fac.url)}">Wiki</button>`:""}${logo?`<span class="hd-logo mi-logo${miSmallLogo(e)?" x3":""}" title="${esc(e.faction&&e.faction!==e.name?`${e.name} · ${e.faction}`:e.name)}"><i class="brand-ic" style="-webkit-mask-image:url('${logo}');mask-image:url('${logo}')" aria-hidden="true"></i></span>`:""}</div></div></div>
    <nav class="mi-tabs" role="tablist">${tabs.map(([k,t])=>`<button class="tab" role="tab" aria-selected="${tab===k}" data-mietab="${k}">${t}</button>`).join("")}</nav>
    ${body}
    <div class="uex-credit">${d.source==="game"?"Contracts from the game files (Quantum's game data); faction details and ranks from the Star Citizen Wiki.":"From the Star Citizen Wiki's mission data."}</div>`; }

// The wiki's page for a contract, opened under its row: where it's offered (one click to the route), the briefing
function miPageHtml(id,hasDesc){ const p=S.mi.page[id];
  if(p===undefined) return `<button class="btn small" data-mipage="${esc(id)}">Where it's offered and more</button>`;
  if(p===null) return `<div class="muted" style="font-size:12.5px">Looking it up on the Star Citizen Wiki…</div>`;
  if(p.error) return `<div class="muted" style="font-size:12.5px">${esc(p.error)} <a class="mi-link" data-mipage="${esc(id)}">Try again</a></div>`;
  if(p.missing) return `<div class="muted" style="font-size:12.5px">The Star Citizen Wiki doesn't have this one yet.</div>`;
  const rows=p.offered_at_rows||[], there=[...(p.pickups_rows||[]),...(p.destinations_rows||[])];
  const place=x=>`<div class="mk-row"><div class="w">${x.place?`<a data-open="${esc(x.place)}">${esc(x.name)}</a>`:esc(x.name)}</div><div class="p"></div>
      ${x.place?`<button class="iconbtn${S.live?.route?.includes(x.place)?" added":""}" data-miadd="${esc(x.place)}" title="Add ${esc(x.place)} to your route">${S.live?.route?.includes(x.place)?"✓":"+"}</button>`:"<span></span>"}
      <div class="m">${x.body?esc(x.body):x.place?"":"Not on Quantum's map yet"}</div></div>`;
  return `${!rows.length&&!there.length&&!p.description?`<div class="muted" style="font-size:12.5px">The wiki doesn't say where it's offered.</div>`:""}
    ${p.description&&!hasDesc?`<p class="mi-text" style="opacity:.85">${esc(p.description)}</p>`:""}
    <div class="vd-grid bp-grid" style="margin-top:6px">${rows.length?`<div><div class="mk-h">Where it's offered</div>${rows.map(place).join("")}${p.offered_at?.more?`<div class="muted" style="font-size:12px">+${p.offered_at.more} more</div>`:""}</div>`:""}
      ${there.length?`<div><div class="mk-h">Where it sends you</div>${there.map(place).join("")}</div>`:""}</div>
    ${p.url?`<button class="btn ghost small" data-ext="${esc(p.url)}" style="margin-top:6px">Open on the wiki</button>`:""}`; }

// =================================================================== no employer picked: the page of employers
// The factions you follow and what's best for you right now (from the ranks you track), then every employer as a card
// (Cards per row applies), with how the work splits up and your latest rep beside them. Searching or filtering goes
// straight to the employers that match.
S.mi.empF=S.mi.empF||"all";
function miOverview(P,d){ const E=d.employers, T=S.rep?.tracked||[], keep=P.querySelector(".mi-ov")?P.scrollTop:null;
  const tracking=new Set(T.map(t=>t.faction.toLowerCase())), fk=e=>(e.faction||e.name).toLowerCase();
  const facs=T.map(t=>{ const [ci,ni]=miRepRank(t.ranks,t.total), cur=t.ranks[ci], nx=ni>=0?t.ranks[ni]:null;
    const pct=nx&&cur?.[1]!=null?Math.max(0,Math.min(100,Math.round((t.total-cur[1])/(nx[1]-cur[1])*100))):100;
    return {t,cur,nx,pct,e:E.find(x=>fk(x)===t.faction.toLowerCase())}; });
  const go=e=>e?`data-mi="${esc(miKey(e))}"`:"";
  const facHtml=facs.length?facs.map(({t,cur,nx,pct,e})=>`<button type="button" class="ogx-card mi-c" ${go(e)}>${e?miIcon(e):""}<span class="t"><small>${esc(t.faction)}${t.scope?`, ${esc(t.scope)}`:""}</small><b>${esc(cur?.[0]||"")}</b>
      <span class="obk-meter"><i style="width:${pct}%"></i></span><small>${nx?`${miN(Math.max(0,Math.round(nx[1]-t.total)))} rep to ${esc(nx[0])}`:"Top rank reached"}${t.gained?` <em class="${t.gained>0?"up":"down"}">${t.gained>0?"+":""}${miN(t.gained)}</em>`:""}</small></span></button>`).join("")
    :`<div class="mi-dempty">You aren't tracking any faction yet. Open an employer and set your rank with them. Quantum then follows your progress and shows what you can take.</div>`;
  const open=[]; for(const e of E) if(tracking.has(fk(e))) for(const m of e.missions) if(miCanTake(e,m)===true) open.push({e,m});
  const pay=open.filter(x=>x.m.reward_max||x.m.reward).sort((a,b)=>(b.m.reward_max||b.m.reward)-(a.m.reward_max||a.m.reward))[0];
  const rep=open.filter(x=>x.m.rep).sort((a,b)=>b.m.rep-a.m.rep)[0], near=facs.filter(x=>x.nx).sort((a,b)=>b.pct-a.pct)[0];
  const best=[pay&&{k:"Highest pay you can take",t:pay.m.title,s:pay.e.name,v:miPay(pay.m.reward,pay.m.reward_max,pay.m.currency),e:pay.e},
    rep&&{k:"Fastest rep",t:rep.m.title,s:rep.e.name,v:`+${miN(rep.m.rep)} rep`,e:rep.e},
    near&&{k:"Closest rank-up",t:`${near.t.faction}${near.t.scope?`, ${near.t.scope}`:""}`,s:`${near.pct}% of the way`,v:near.nx[0],e:near.e}].filter(Boolean);
  const bestHtml=best.length?best.map(x=>`<button type="button" class="ogx-card mi-c hl" ${go(x.e)}><span class="t"><small>${esc(x.k)}</small><b class="v">${esc(x.v)}</b><span class="n">${esc(x.t)}</span><small>${esc(x.s)}</small></span></button>`).join("")
    :`<div class="mi-dempty">${T.length?"Nothing Quantum can confirm you're able to take yet. Open an employer to see its contracts and the rank each one needs.":"Track a faction's rank to see the best contracts you can take right now."}</div>`;
  const rankOf=e=>{ const t=T.filter(x=>x.faction.toLowerCase()===fk(e)); if(!t.length) return ""; const [ci]=miRepRank(t[0].ranks,t[0].total); return t[0].ranks[ci]?.[0]||""; };
  const q=S.mi.q.trim().toLowerCase(), F=S.mi.empF, shown=miShown(), list=!!(q||S.mi.type||F==="mine"||S.mi.all), so=S.mi.sort||"count";
  const law=e=>({"":"",bad:`<em class="bad">Unlawful</em>`,mix:`<em class="mix">Some unlawful</em>`})[miLaw(e)];
  const none=`<div class="empty">No employers match.<br><br><button class="btn small" data-miclear="1">Clear search and filters</button></div>`;
  // One kind of work, a search or the whole list: a table to sort
  const table=()=>{ const w=S.mi.type, rows=shown.map(e=>{ const M=w?e.missions.filter(m=>miTypeHit(m.type,w)):e.missions; return {e,n:w?M.length:e.count,top:w?miTop(M):e.reward[1]??null,M}; });
    if(so==="count") rows.sort((a,b)=>b.n-a.n); else if(so==="pay") rows.sort((a,b)=>(b.top||0)-(a.top||0)); else rows.sort((a,b)=>a.e.name.localeCompare(b.e.name,undefined,{sensitivity:"base"}));
    const th=(k,t,c)=>`<th${c?` class="${c}"`:""}${so===k?` aria-sort="${k==="name"?"ascending":"descending"}"`:""}><button type="button" data-misort="${k}">${t}${so===k?` <i>${k==="name"?"▲":"▼"}</i>`:""}</button></th>`;
    return `<div class="rb-head mi-lh"><button class="btn" data-miclear="1">← All kinds of work</button><h3>${w?esc(miTypeName(w)):q?`“${esc(S.mi.q.trim())}”`:F==="mine"?"Employers you track":"Every employer"}</h3><span class="muted">${miN(rows.length)} employer${rows.length===1?"":"s"}, ${miN(rows.reduce((a,r)=>a+r.n,0))} contracts. Click a heading to sort.</span></div>
      ${rows.length?`<div class="pt-wrap"><table class="pt mi-tb"><thead><tr>${th("name","Employer")}<th>Kinds of work</th>${th("count","Contracts","n")}${th("pay","Top pay (aUEC)","n")}<th>Your rank</th></tr></thead><tbody>${rows.map(({e,n,top,M})=>{ const hit=q&&!`${e.name} ${e.faction||""}`.toLowerCase().includes(q)?e.missions.filter(m=>m.title.toLowerCase().includes(q)):[], r=rankOf(e);
        return `<tr data-mi="${esc(miKey(e))}"><td><div class="mi-nm">${miIcon(e)}<div><button type="button" class="pt-a">${esc(e.name)}</button><small>${[e.faction&&fk(e)!==e.name.toLowerCase()?esc(e.faction):"",law(e),hit.length?`${esc(hit[0].title)}${hit.length>1?`, and ${hit.length-1} more`:""}`:""].filter(Boolean).join(" ")||"&nbsp;"}</small></div></div></td>
          <td class="mi-ty">${esc([...new Set(M.map(m=>m.type||"Other"))].slice(0,3).join(", "))}</td><td class="n">${miN(n)}</td><td class="n">${top!=null?`<b>${miN(top)}</b>`:`<span class="muted">Not listed</span>`}</td><td>${r?`<span class="up">${esc(r)}</span>`:`<span class="muted">Not tracked</span>`}</td></tr>`; }).join("")}</tbody></table></div>`:none}`; };
  // The page itself: a card per kind of work with its main employers
  const board=()=>{ const G=MI_GROUPS.map(([k,name,ic])=>{ const R=[]; for(const e of shown){ const M=e.missions.filter(m=>miGroupOf(m.type)===k); if(M.length) R.push({e,n:M.length,top:miTop(M)}); }
      const mine=x=>tracking.has(fk(x.e)); R.sort((a,b)=>mine(b)-mine(a)||(so==="name"?0:so==="pay"?(b.top||0)-(a.top||0):b.n-a.n)||a.e.name.localeCompare(b.e.name)); return {k,name,ic,R,n:R.reduce((a,x)=>a+x.n,0)}; }).filter(g=>g.R.length).sort((a,b)=>(a.k==="else")-(b.k==="else")||Math.min(6,b.R.length)-Math.min(6,a.R.length)||b.n-a.n);
    return `<div class="rb-head"><h3>Who's hiring</h3><span class="muted">${miN(shown.length)} employers by kind of work. An employer can be under more than one.</span><button type="button" class="btn small ghost" data-miall2="1">See them all in one list</button></div>
      ${G.length?`<div class="mi-board">${G.map(g=>`<section class="ogx-card mi-g"><button type="button" class="mi-g-h" data-miwork="g:${g.k}">${typeof jbIc==="function"?jbIc(g.ic):""}<span><b>${g.name}</b><small>${miN(g.n)} contracts</small></span><i aria-hidden="true">›</i></button>
        <div class="mi-g-c" aria-hidden="true"><span>Employer</span><span>Contracts</span><span>Top pay</span></div>
        ${g.R.slice(0,6).map(({e,n,top})=>{ const r=rankOf(e), sub=[r?`<em class="up">${esc(r)}</em>`:"",law(e)].filter(Boolean).join(" "); return `<button type="button" class="mi-r" data-mi="${esc(miKey(e))}" title="${esc(e.name)}">${miIcon(e)}<span class="t"><b>${esc(e.name)}</b>${sub?`<small>${sub}</small>`:""}</span><span class="c">${miN(n)}</span><span class="p">${top!=null?miN(top):"–"}</span></button>`; }).join("")}
        <button type="button" class="mi-more" data-miwork="g:${g.k}">${g.R.length>6?`See all ${g.R.length} employers`:"Open as a list"}</button></section>`).join("")}${miRepOverview()}</div>`:none}`; };
  P.innerHTML=`<div class="mi-ov">${list||F!=="all"?"":`<div class="mi-you"><section><div class="rb-head"><h3>Your factions</h3></div><div class="mi-cs">${facHtml}</div></section>
      <section><div class="rb-head"><h3>Best for you right now</h3></div><div class="mi-cs">${bestHtml}</div></section></div>`}
    ${list?table():board()}
    <div class="uex-credit">${d.source==="game"?"From the game files (Quantum's game data). Ranks from the Star Citizen Wiki.":"From the Star Citizen Wiki's mission data."}</div></div>`;
  S.mi.listing=list; colsSync();
  if(keep!=null) P.scrollTop=keep; if(S.mi.back!=null){ P.scrollTop=S.mi.back; S.mi.back=null; } }
// Can you take this contract with the rank you've set? true / false, or null when Quantum can't tell (no rank set
// for that faction, or the contract doesn't say which rank it needs). The contract's rank is counted from the
// bottom of the track that matches its kind of work (Bounty → Bounty Hunting), else the faction's first one you track.
function miCanTake(e,m){ const T=miRepTracked(e.faction||e.name); if(!T.length) return null;
  const w=String(m.type||"").toLowerCase().split(/\s+/)[0]||"";
  const t=T.find(x=>x.scope&&w&&x.scope.toLowerCase().startsWith(w.slice(0,5)))||T[0];
  // a place on the ladder as a level, not counting the below-zero standings ("Not eligible") under it
  const level=i=>i-t.ranks.slice(0,i).filter(r=>r[1]!=null&&r[1]<0).length;
  const [ci]=miRepRank(t.ranks,t.total), lvl=level(ci);
  const need=miNeedLevel(t,m,level);
  // no rank asked at all (Covalex's local deliveries): anyone can take it
  if(need==null&&(m.rank==null||m.rank==="")&&!/\bRank\b/.test(String(m.title||""))) return true;
  return need==null?null:need<=lvl; }
// The level a contract needs. The game data gives it as a number, or (hauling and most others) as the rank's NAME:
// "Member", filled into the title ("~mission(ReputationRank) Rank - Direct Cargo Haul" -> "Member Rank - …"). Only
// numbers were understood before, so a named rank read as "not stated" and "You can take now" listed nothing.
function miNeedLevel(t,m,level){
  if(typeof m.rank==="number") return m.rank;
  const s=String(m.rank||"").trim(), d=s.match(/^\D*(\d+)\D*$/);
  if(d) return +d[1];
  const name=(s||(String(m.title||"").match(/^\s*([A-Za-z][A-Za-z ]*?)\s+Rank\b/)||[])[1]||"").toLowerCase();
  if(!name) return null;
  const i=t.ranks.findIndex(r=>String(r[0]||"").toLowerCase()===name);
  return i<0?null:level(i); }
function miNeedName(e,m){ if(m.rank==null||m.rank==="") return "";
  if(typeof m.rank!=="number"&&!/^\d+$/.test(String(m.rank))) return String(m.rank);
  const fac=S.mi.fac[e.faction||e.name], tr=miTracks(fac), w=String(m.type||"").toLowerCase().split(/\s+/)[0]||"";
  const t=tr.find(x=>w&&x.name.toLowerCase().startsWith(w.slice(0,5)))||(tr.length===1?tr[0]:null);
  return (t?.ranks.find(r=>r[3]===+m.rank)||t?.ranks[+m.rank])?.[0]||`Rank ${m.rank}`; }
$("mi-q").oninput=e=>{ S.mi.q=e.target.value; miBack(); miRender(); };
$("mi-type").onchange=e=>{ S.mi.type=e.target.value; miBack(); miRender(); };
$("mi-sort").onchange=e=>{ S.mi.sort=e.target.value; miBack(); miRender(); };
$("mi-chips").onclick=e=>{ const b=e.target.closest("[data-miempf]"); if(!b) return; S.mi.empF=b.dataset.miempf; miBack(); miRenderList(); miRender(); };
$("mi-panel").addEventListener("click",async ev=>{ const t=ev.target;
  if(t.closest("[data-miall]")){ const at=S.mi.from; miBack(); S.mi.back=at||0; return miRender(); }
  if(t.closest("[data-miretry]")){ S.mi.data=null; return openMissions(); }
  if(t.closest("[data-miclear]")){ S.mi.q=""; S.mi.type=""; S.mi.empF="all"; S.mi.all=false; $("mi-panel").scrollTop=0; $("mi-q").value=""; $("mi-type").value=""; miRenderList(); return miRender(); }
  const wk=t.closest("[data-miwork]"); if(wk){ S.mi.type=wk.dataset.miwork; $("mi-type").value=S.mi.type; $("mi-panel").scrollTop=0; miRender(); $("mi-panel").scrollTop=0; return; }
  if(t.closest("[data-miall2]")){ S.mi.all=true; miRender(); $("mi-panel").scrollTop=0; return; }
  const hs=t.closest("[data-misort]"); if(hs){ S.mi.sort=hs.dataset.misort; $("mi-sort").value=S.mi.sort; return miRender(); }
  const pick=t.closest("[data-mi]"); if(pick){ S.mi.from=$("mi-panel").scrollTop; S.mi.sel=pick.dataset.mi; S.mi.open=null; S.mi.etab="contracts"; S.mi.cf="all"; $("mi-panel").scrollTop=0; miRenderList(); return miRender(); }
  const ext=t.closest("[data-ext]"); if(ext){ openUrl(ext.dataset.ext); return; }
  const tg=t.closest("[data-mitoggle]"); if(tg){ S.mi.open=S.mi.open===tg.dataset.mitoggle?null:tg.dataset.mitoggle; return miRender(); }
  const fr=t.closest("[data-mifretry]"); if(fr){ delete S.mi.fac[fr.dataset.mifretry]; return miRender(); }
  const op=t.closest("[data-open]"); if(op){ const n=op.dataset.open; if(S.locMap?.[n]){ select({kind:"loc",name:n}); focusLoc(n,true); } return; }
  const ad=t.closest("[data-miadd]"); if(ad){ await addStops([ad.dataset.miadd]); return miRender(); }
  const pg=t.closest("[data-mipage]"); if(pg){ const id=pg.dataset.mipage, [ek]=id.split("|"), e=S.mi.data.employers.find(x=>miKey(x)===ek);
    const m=e?.missions.find(x=>`${ek}|${x.code||x.ref||x.title}`===id); if(!m) return;
    S.mi.page[id]=null; miRender();
    let r; try{ r=await api().mission_page(m.ref||null,m.code||null,m.raw_title||m.title); }catch(_){ r={ok:false,error:"Couldn't look it up"}; }
    S.mi.page[id]=r.ok?(r.found?r.info:{missing:true}):{error:r.error}; if(S.tab==="missions") miRender(); } });

// =================================================================== Rep Tracker & employer dossiers
// You set your current rank with a faction once (its ranks come from the Star Citizen Wiki); from then on every
// contract you finish adds the reputation the game files give it (api_personal rep_*). A failed contract counts
// as losing the same amount (an estimate); abandoned ones change nothing. The dossier: how your work for them went.
async function miRepLoad(){ try{ const r=await api().rep_state(); if(r?.ok){ S.rep=r;
    if(r.sync?.busy&&!S.repAgain) S.repAgain=setTimeout(async()=>{ S.repAgain=null; await miRepLoad(); if(S.tab==="missions"&&!S.repEdit) miRender(); },2000); } }catch(_){} return S.rep; }
// A faction's reputation tracks ("Bounty Hunting", "Security"…) with the ranks' real names, from its wiki page;
// a faction whose page has none falls back to the mission records' ranks. -> [{name, ranks: [[name, rep, perk, level]]}]
// (Names still in the game's key form, "Delivery_Rank2", are given their mobiGlas names: missions_wiki KNOWN_RANKS.)
const MI_KNOWN={factionreputation:["Neutral","Jr. Contractor","Contractor","Sr. Contractor","Veteran Contractor","Head Contractor","Elite Contractor"],
  factionrep:["Neutral","Jr. Contractor","Contractor","Sr. Contractor","Veteran Contractor","Head Contractor","Elite Contractor"],
  security:["Applicant","Security Trainee","Jr. Security Contractor","Security Contractor","Sr. Security Contractor","Lead Security Contractor","Elite Security Contractor"],
  delivery:["Trainee","Rookie","Junior","Member","Experienced","Senior","Master"],hauling:["Trainee","Rookie","Junior","Member","Experienced","Senior","Master"],
  wikelo:["New Customer","Very Good Customer","Very Best Customer"]};
function miKnownName(n,scope){ const s=String(n||""); if(/noteligible$/i.test(s)) return "Not eligible";
  const m=s.match(/^(?:([A-Za-z]+)_)?Rank[ _]?(\d+)$/i); if(!m) return s;
  for(const k of [m[1],scope]){ const L=MI_KNOWN[String(k||"").toLowerCase().replace(/[^a-z]/g,"")]; if(L&&+m[2]<L.length) return L[+m[2]]; }
  return miRankName(s); }
function miTracks(fac){ if(!fac||fac.error) return [];
  if(fac.tracks?.length) return fac.tracks.map(t=>({...t,ranks:t.ranks.map(r=>[miKnownName(r[0],t.name),...r.slice(1)])}));
  return fac.ranks?.length?[{name:"Reputation",ranks:fac.ranks.map(([n,x],i)=>[miKnownName(n,""),x,"",i])}]:[]; }
const miRepTracked=name=>(S.rep?.tracked||[]).filter(t=>t.faction.toLowerCase()===String(name).toLowerCase());
const miRepLog=name=>(S.rep?.log||[]).filter(x=>(x.faction||"").toLowerCase()===String(name).toLowerCase());
// where a total sits on the ranks: [current index, next index or -1]
function miRepRank(ranks,total){ let cur=0; ranks.forEach((r,i)=>{ if(r[1]!=null&&total>=r[1]) cur=i; });
  const nx=ranks.findIndex((r,i)=>i>cur&&r[1]!=null&&r[1]>total); return [cur,nx]; }
function miRepCard(fname,fac){ const T=miRepTracked(fname), log=miRepLog(fname), tracks=miTracks(fac);
  const done=log.filter(x=>x.status==="complete"), failed=log.filter(x=>x.status==="failed"), ab=log.filter(x=>x.status==="abandoned");
  const uniq=L=>new Set(L.map(x=>x.id)).size, earned=done.reduce((a,x)=>a+(x.reward||0),0);
  const dossier=`<div class="mi-dos">${[["Completed",uniq(done)],["Failed",uniq(failed)],["Abandoned",uniq(ab)],["aUEC earned",earned?miN(Math.round(earned)):"–"]]
    .map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
  const recent=log.slice(0,5).map(x=>`<div class="mi-rl"><span class="st ${x.status}">${x.status==="complete"?"Completed":x.status==="failed"?"Failed":"Abandoned"}</span><span class="tt">${esc(x.title)}${x.scope?` <small>· ${esc(x.scope)}</small>`:""}</span>
      <b class="${x.amount>0?"up":x.amount<0?"down":""}">${x.amount>0?"+":""}${x.amount?miN(x.amount):"±0"} rep${x.estimated?" <small>(est.)</small>":""}</b><small>${esc(agoTs(x.at))}</small></div>`).join("");
  // one row per track you follow
  const rowT=t=>{ const [ci,ni]=miRepRank(t.ranks,t.total), cur=t.ranks[ci], nx=ni>=0?t.ranks[ni]:null, sc=t.scope||"";
    const pct=nx&&cur?.[1]!=null?Math.max(0,Math.min(100,Math.round((t.total-cur[1])/(nx[1]-cur[1])*100))):100;
    const per=done.length?done.filter(x=>!x.scope||!sc||x.scope.toLowerCase()===sc.toLowerCase()).reduce((a,x)=>a+x.amount,0)/Math.max(1,uniq(done)):0;
    return `<div class="mi-rtk"><div class="mi-rep-top"><div>${sc?`<div class="mi-track-h">${esc(sc)}</div>`:""}<div class="mi-rep-rank">${esc(cur?.[0]||"")}</div>
        <div class="muted" style="font-size:12.5px">Rank ${ci+1} of ${t.ranks.length} · ${miN(Math.round(t.total))} rep</div></div>
        <div class="mi-rep-gain ${t.gained>0?"up":t.gained<0?"down":""}">${t.gained>0?"+":""}${miN(t.gained)} rep<small>since you set it ${esc(agoTs(t.set_at))}</small></div></div>
      <div class="obk-meter lg"><i style="width:${pct}%"></i></div>
      <div class="muted" style="font-size:12.5px;margin-top:6px">${nx?`${miN(Math.max(0,Math.round(nx[1]-t.total)))} rep to <b style="color:var(--ink)">${esc(nx[0])}</b>${per>0?` · about ${Math.ceil((nx[1]-t.total)/per)} more contracts like your recent ones`:""}`:"Top rank reached"}</div>
      <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn small ghost" data-repedit="${esc(sc)}">Change my rank</button>
        <input class="field" data-repadjv="${esc(sc)}" inputmode="decimal" placeholder="e.g. 250 or -100" style="width:130px;padding:5px 8px" aria-label="Reputation to add or take off">
        <button class="btn small ghost" data-repadj="${esc(sc)}" title="A mission Quantum didn't see, or a correction">Add by hand</button>
        <span class="spacer"></span><button class="btn small ghost" data-repclear="${esc(sc)}">Stop tracking</button></div></div>`; };
  // the form: pick the track (when there's more than one), your rank in it, and how far in you are
  const editing=S.repEdit&&S.repEdit.f===fname?S.repEdit:null, followed=new Set(T.map(t=>(t.scope||"").toLowerCase()));
  const free=tracks.filter(t=>editing?true:!followed.has((tracks.length>1?t.name:"").toLowerCase()));
  const selT=editing?.scope!=null?(tracks.find(t=>t.name===editing.scope)||free[0]):(free.find(t=>t.name===S.repTrack)||free[0]);
  const form=selT?`<div class="mi-rep-form">${tracks.length>1?`<label class="obk-fl" style="margin:0"><span>Track</span><select class="field" data-reptrack="1">${(editing?tracks:free).map(t=>`<option ${t===selT?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label>`:""}
      <label class="obk-fl" style="margin:0"><span>My rank</span><select class="field" data-repsel="1">${(()=>{ const first=Math.max(0,selT.ranks.findIndex(r=>r[1]==null||r[1]>=0)), cur=editing?miRepTracked(fname).find(x=>(x.scope||"")===(editing.scope||""))?.rank_set:null;
        return selT.ranks.map(([n,x],i)=>`<option value="${i}" ${i===(cur??first)?"selected":""}>${esc(n)}${x!=null&&x>=0?` (${miN(x)} rep)`:x!=null&&x<0?" (below zero)":""}</option>`).join(""); })()}</select></label>
      <label class="obk-fl" style="margin:0"><span>Rep into that rank (optional)</span><input class="field" data-reppts="1" inputmode="decimal" placeholder="0" style="width:140px"></label>
      <button class="btn small primary" data-repset="${esc(tracks.length>1?selT.name:"")}">${editing?"Save":"Track my rep"}</button>${editing?`<button class="btn small ghost" data-repcancel="1">Cancel</button>`:""}</div>`:"";
  const body=(T.filter(t=>!(editing&&(t.scope||"")===(editing.scope||""))).map(rowT).join(""))
    +(editing?form:!tracks.length?`<div class="muted" style="font-size:13px">${fac===null||fac===undefined?"Looking up this faction's ranks…":`The Star Citizen Wiki doesn't list ranks for ${esc(fname)}, so Quantum can't follow your rank here. Your contracts for them are still counted below.`}</div>`
      :free.length?`${T.length?`<div class="mk-h" style="margin-top:14px">Follow another track</div>`:`<div class="muted" style="font-size:13px;margin-bottom:8px">Set your current rank (your mobiGlas shows it under Reputation). From then on, every contract you finish for ${esc(fname)} is added.</div>`}${form}`:"");
  return `<div class="vd-sec mi-rep" style="margin-top:14px"><div class="mk-h">Your reputation &amp; dossier</div>${body}
    ${log.length?`<div class="mk-h" style="margin-top:14px">Your work for ${esc(fname)}</div>${dossier}<div class="mi-rls">${recent}</div>`:`<div class="muted" style="font-size:12.5px;margin-top:10px">No finished contracts for ${esc(fname)} seen in your Game.log yet.</div>`}
    <div class="muted" style="font-size:11.5px;margin-top:8px">Reputation per contract comes from the game files. A failed contract is counted as losing the same amount (an estimate); abandoned ones don't change it.</div>
    <div style="margin-top:8px">${typeof ivSyncLine==="function"?ivSyncLine(S.rep?.sync):""}</div></div>`; }
function miRepOverview(){ const log=(S.rep?.log||[]).filter(x=>x.faction).slice(0,6); if(!log.length) return "";      // your ranks themselves are at the top (Your factions)
  return `<section class="ogx-card mi-lately"><h3>Latest rep</h3>${log.map(x=>`<div><span class="tt"><b>${esc(x.title)}</b><small>${esc(x.faction)}, ${x.status==="complete"?"completed":x.status==="failed"?"failed":"abandoned"} ${esc(agoTs(x.at))}</small></span><b class="${x.amount>0?"up":x.amount<0?"down":""}">${x.amount>0?"+":""}${x.amount?miN(x.amount):"±0"}</b></div>`).join("")}
    <p class="muted">${typeof ivSyncLine==="function"?ivSyncLine(S.rep?.sync):""}</p></section>`; }
$("mi-panel").addEventListener("change",ev=>{ const s=ev.target.closest("[data-reptrack]"); if(!s) return; S.repTrack=s.value; if(S.repEdit) S.repEdit.scope=s.value; miRender(); });
$("mi-panel").addEventListener("click",async ev=>{ const t=ev.target, P=$("mi-panel");
  const cur=()=>{ const e=S.mi.data?.employers.find(x=>miKey(x)===S.mi.sel); return e?(e.faction||e.name):null; };
  const set=t.closest("[data-repset]"); if(set){ const f=cur(); if(!f) return; const sc=set.dataset.repset||null, tr=miTracks(S.mi.fac[f]), tk=tr.find(x=>x.name===sc)||tr[0];
    const old=miRepTracked(f).find(x=>(x.scope||"")===(sc||""));
    const i=+(P.querySelector("[data-repsel]")?.value||0), pts=obkNum(P.querySelector("[data-reppts]")?.value||"0");
    const ranks=(tk?.ranks||old?.ranks||[]).map(r=>[r[0],r[1]]);
    const r=await api().rep_set(f,i,ranks,pts>0?pts:0,sc); if(!r.ok) return toast(r.error); S.rep=r; S.repEdit=null; miRender(); return toast(`Tracking your rep with ${f}${sc?` (${sc})`:""}`); }
  const ed=t.closest("[data-repedit]"); if(ed){ S.repEdit={f:cur(),scope:ed.dataset.repedit||null}; return miRender(); }
  if(t.closest("[data-repcancel]")){ S.repEdit=null; return miRender(); }
  const adj=t.closest("[data-repadj]"); if(adj){ const sc=adj.dataset.repadj, inp=[...P.querySelectorAll("[data-repadjv]")].find(x=>x.dataset.repadjv===sc), raw=inp?.value||"";
    const v=obkNum(raw.replace(/^\s*[+\-−]/,"")), amt=/^\s*[-−]/.test(raw)?-Math.abs(v):v;
    if(!amt) return toast("How much rep? (e.g. 250, or -100)"); const r=await api().rep_adjust(cur(),amt,"",sc||null); if(!r.ok) return toast(r.error); S.rep=r; miRender(); return toast("Added"); }
  const cl=t.closest("[data-repclear]"); if(cl){ const f=cur(), sc=cl.dataset.repclear||null;
    if(!await qConfirm({title:`Stop tracking your rep with ${f}${sc?` (${sc})`:""}?`,text:"Your rank comes off. The contracts Quantum saw stay in the dossier.",ok:"Stop tracking"})) return;
    const r=await api().rep_clear(f,sc); if(r.ok){ S.rep=r; miRender(); } } });
setInterval(()=>{ if(S.tab==="missions"&&!S.repEdit&&!document.activeElement?.closest?.("#mi-panel input,#mi-panel select")) miRepLoad().then(()=>{ if(S.tab==="missions") miRender(); }); },60000);

// the employer page's tabs, contract filter and sort
$("mi-panel").addEventListener("click",ev=>{ const t=ev.target;
  const tb=t.closest("[data-mietab]"); if(tb){ S.mi.etab=tb.dataset.mietab; return miRender(); }
  // "Track my rank": to the Ranks tab, straight to the form (its rank list open to pick from)
  if(t.closest("[data-mitrack]")){ S.mi.etab="ranks"; miRender();
    requestAnimationFrame(()=>{ const box=$("mi-panel").querySelector(".mi-rep"), sel=box?.querySelector("[data-repsel]");
      box?.scrollIntoView({block:"center",behavior:"smooth"}); if(box){ box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash"); }
      setTimeout(()=>sel?.focus(),350); }); return; }
  const cf=t.closest("[data-micf]"); if(cf){ S.mi.cf=cf.dataset.micf; return miRender(); } });
$("mi-panel").addEventListener("change",ev=>{ const s=ev.target.closest("[data-micsort]"); if(!s) return; S.mi.csort=s.value; miRender(); });

// =================================================================== who a contract is from, and your rep with them
// The name under a contract's details (Given by, Home > Contracts, profile.js) opens a small window beside the card: your rank
// in each reputation track you follow with that faction, how far the next one is, what this contract adds and how your
// work for them went. Not tracking them yet: you set your rank right there. You stay in Contracts all along.
const cpvOf=id=>S.cw?.[id]?.provider||null;
const cpvIcon=p=>miIcon({name:p.name,faction:p.faction,types:[p.type].filter(Boolean),lawful:1});
// each faction the contract pays rep with (nearly always one), with what it adds; else just the faction it's from
function cpvFactions(p){ const m=new Map(); for(const r of p.rep||[]){ if(!m.has(r.faction)) m.set(r.faction,[]); m.get(r.faction).push(r); }
  if(!m.size&&p.faction) m.set(p.faction,[]); return [...m]; }
const cpvPct=(t,cur,nx)=>nx&&cur?.[1]!=null?Math.max(0,Math.min(100,Math.round((t.total-cur[1])/(nx[1]-cur[1])*100))):100;
function cpvLink(id){ const p=cpvOf(id); if(!p) return "";
  if(!S.rep&&!S.cpvRep) S.cpvRep=miRepLoad().then(()=>renderContracts());                  // your ranks, shown beside the name: once
  const f=cpvFactions(p)[0]?.[0], sc=(p.rep||[])[0]?.scope, T=f?miRepTracked(f):[], t=T.find(x=>x.scope&&sc&&x.scope.toLowerCase()===sc.toLowerCase())||T[0];
  const rank=t?t.ranks[miRepRank(t.ranks,t.total)[0]]?.[0]:"";
  return `<button type="button" class="cpv-a" data-cprov="${esc(id)}" aria-haspopup="dialog" title="Your reputation with ${esc(f||p.name)}">${esc(p.name)}</button>${rank?` <span class="muted">${esc(rank)}</span>`:""}`; }
function cpvClose(){ const el=$("cpv"); if(!el) return; el.remove(); clearInterval(S.cpv?.timer); const id=S.cpv?.id; S.cpv=null;
  document.querySelector(`[data-cprov="${CSS.escape(id||"")}"]`)?.focus({preventScroll:true}); }
function cpvOpen(id,btn){ if(S.cpv?.id===id) return cpvClose(); cpvClose(); const p=cpvOf(id); if(!p) return;
  const b=btn.getBoundingClientRect(), card=(btn.closest(".contract")||btn).getBoundingClientRect();
  const el=Object.assign(document.createElement("div"),{id:"cpv",className:"cpv",tabIndex:-1}); el.setAttribute("role","dialog"); el.setAttribute("aria-label",`Your reputation with ${p.name}`);
  document.body.appendChild(el); S.cpv={id,p,x:card.right+10,y:b.top-10,left:card.left,edit:null,track:{}}; cpvRender(); el.focus({preventScroll:true});
  miRepLoad().then(cpvRender);
  for(const [f] of cpvFactions(p)) cpvRanks(f);
  // a contract that finishes while it's open shows up in it
  S.cpv.timer=setInterval(()=>{ if(!el.contains(document.activeElement)||!/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) miRepLoad().then(cpvRender); },15000); }
// a faction's ranks from the wiki (kept with the Missions tab's, so each is looked up once)
async function cpvRanks(f,again){ if(again) delete S.mi.fac[f]; if(S.mi.fac[f]!==undefined) return; S.mi.fac[f]=null; cpvRender();
  let r; try{ r=await api().faction_info(f); }catch(_){ r={ok:false}; } S.mi.fac[f]=r.ok?(r.found?r.faction:false):{error:r.error||"Couldn't look it up"}; cpvRender(); }
// beside the card when there's room, else over it, always whole on the screen
function cpvPlace(){ const el=$("cpv"), o=S.cpv; if(!el||!o) return; const w=el.offsetWidth, h=el.offsetHeight;
  el.style.left=Math.max(8,o.x+w<=innerWidth-8?o.x:Math.min(o.left+16,innerWidth-w-8))+"px"; el.style.top=Math.max(8,Math.min(o.y,innerHeight-h-8))+"px"; }
function cpvForm(f,tracks,editing){ const T=miRepTracked(f), followed=new Set(T.map(t=>(t.scope||"").toLowerCase())), many=tracks.length>1;
  const free=editing!=null?tracks.filter(t=>!many||t.name===editing):tracks.filter(t=>!followed.has((many?t.name:"").toLowerCase())); if(!free.length) return "";
  const want=String((S.cpv.p.rep||[]).find(r=>r.faction===f)?.scope||S.cpv.p.type||"").toLowerCase().slice(0,5);
  const tk=free.find(t=>t.name===S.cpv.track[f])||free.find(t=>want&&t.name.toLowerCase().startsWith(want))||free[0];
  const was=editing!=null?T.find(x=>(x.scope||"")===(many?editing:""))||null:null, cur=was?miRepRank(tk.ranks,was.total)[0]:Math.max(0,tk.ranks.findIndex(r=>r[1]==null||r[1]>=0));
  return `<div class="cpv-form" data-f="${esc(f)}">${many&&editing==null?`<label>Track<select class="field" data-cpvtrack="1">${free.map(t=>`<option ${t===tk?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label>`:""}
    <label>My rank<select class="field" data-cpvrank="1">${tk.ranks.map(([n,x],i)=>`<option value="${i}" ${i===cur?"selected":""}>${esc(n)}${x!=null&&x>=0?` (${miN(x)} rep)`:""}</option>`).join("")}</select></label>
    <label>Rep into that rank (optional)<input class="field" data-cpvpts="1" inputmode="decimal" placeholder="0"></label>
    <div class="row" style="gap:6px"><button type="button" class="btn small primary" data-cpvsave="${esc(many?tk.name:"")}">${editing!=null?"Save":"Track my rep"}</button>${editing!=null?`<button type="button" class="btn small ghost" data-cpvcancel="1">Cancel</button>`:""}</div></div>`; }
function cpvRender(){ const el=$("cpv"), o=S.cpv; if(!el||!o) return; const p=o.p, a=document.activeElement;
  if(el.contains(a)&&a.tagName==="INPUT"&&a.value) return;                                  // typing: not redrawn under it
  const F=cpvFactions(p), body=F.map(([f,adds])=>{ const T=miRepTracked(f), log=miRepLog(f), fac=S.mi.fac[f], tracks=miTracks(fac), n=s=>new Set(log.filter(x=>x.status===s).map(x=>x.id)).size;
    const add=t=>adds.filter(r=>!t||!r.scope||!t.scope||r.scope.toLowerCase()===t.scope.toLowerCase()).reduce((x,r)=>x+r.amount,0), total=add(null);
    const rows=T.map(t=>{ if(o.edit&&o.edit.f===f&&o.edit.s===(t.scope||"")) return cpvForm(f,tracks,t.scope||"");
      const [ci,ni]=miRepRank(t.ranks,t.total), cur=t.ranks[ci], nx=ni>=0?t.ranks[ni]:null, pct=cpvPct(t,cur,nx), left=nx?Math.max(0,Math.round(nx[1]-t.total)):0, k=add(t);
      return `<div class="cpv-t"><div class="cpv-r"><div>${t.scope?`<small>${esc(t.scope)}</small>`:""}<b>${esc(cur?.[0]||"")}</b></div><span>${miN(Math.round(t.total))} rep</span></div>
        <div class="obk-meter"><i style="width:${pct}%"></i></div>
        <div class="cpv-n">${nx?`${miN(left)} rep to <b>${esc(nx[0])}</b>${k>0?`. ${left<=k?"This contract gets you there.":`About ${miN(Math.ceil(left/k))} contracts like this one.`}`:""}`:"Top rank reached"}</div>
        ${tracks.length?`<button type="button" class="cpv-a" data-cpvedit="${esc(t.scope||"")}" data-f="${esc(f)}">Change my rank</button>`:""}</div>`; }).join("");
    const none=T.length?"":tracks.length?`<p class="muted">Set your rank with them once. Your mobiGlas shows it under Reputation. Quantum then adds every contract you finish.</p>${cpvForm(f,tracks,null)}`
      :`<p class="muted">${fac==null?"Looking up their ranks…":fac?.error?`${esc(fac.error)} <button type="button" class="cpv-a" data-cpvretry="${esc(f)}">Try again</button>`:"The Star Citizen Wiki doesn't list ranks for them, so Quantum can't follow yours."}</p>`;
    return `<section>${F.length>1||f.toLowerCase()!==p.name.toLowerCase()?`<h4>${esc(f)}</h4>`:""}${rows}${none}
      <div class="cpv-s"><div><span>This contract</span><b class="${total>0?"up":""}">${total?`+${miN(total)} rep`:"No rep listed"}</b></div><div><span>Completed</span><b>${n("complete")}</b></div><div><span>Failed</span><b>${n("failed")}</b></div></div></section>`; }).join("");
  el.innerHTML=`<header>${cpvIcon(p)}<div><h3>${esc(p.name)}</h3>${p.type?`<small>${esc(p.type)}</small>`:""}</div><button type="button" class="close" data-cpvx="1" aria-label="Close">×</button></header>
    ${body||`<p class="muted">The game files don't say which faction this contract's reputation is with.</p>`}
    <footer><button type="button" class="btn small ghost" data-cpvgo="1" title="Their page in Missions: every contract, rank and perk">Open in Missions</button></footer>`;
  cpvPlace(); }
document.addEventListener("click",async e=>{ const el=$("cpv"), o=S.cpv; if(!el||!o) return; const t=e.target;
  if(!el.contains(t)){ if(t.isConnected&&!t.closest("[data-cprov]")) cpvClose(); return; }
  if(t.closest("[data-cpvx]")) return cpvClose();
  const ed=t.closest("[data-cpvedit]"); if(ed){ o.edit={f:ed.dataset.f,s:ed.dataset.cpvedit}; return cpvRender(); }
  if(t.closest("[data-cpvcancel]")){ o.edit=null; return cpvRender(); }
  const re=t.closest("[data-cpvretry]"); if(re) return cpvRanks(re.dataset.cpvretry,true);
  const sv=t.closest("[data-cpvsave]"); if(sv){ const box=sv.closest(".cpv-form"), f=box.dataset.f, sc=sv.dataset.cpvsave||null, tr=miTracks(S.mi.fac[f]), tk=tr.find(x=>x.name===sc)||tr[0]; if(!tk) return;
    const raw=box.querySelector("[data-cpvpts]").value, pts=raw.trim()?obkNum(raw):0; if(!(pts>=0)) return toast("How much rep into that rank? A number, like 250");
    sv.disabled=true; let r; try{ r=await api().rep_set(f,+box.querySelector("[data-cpvrank]").value,tk.ranks.map(x=>[x[0],x[1]]),pts,sc); }catch(_){ r={ok:false,error:"Couldn't save that. Try again"}; }
    if(!r.ok){ sv.disabled=false; return toast(r.error); }
    S.rep=r; if(S.cpv){ S.cpv.edit=null; el.focus({preventScroll:true}); cpvRender(); } renderContracts(); return toast(`Tracking your rep with ${f}${sc?` (${sc})`:""}`); }
  if(t.closest("[data-cpvgo]")){ const p=o.p; cpvClose(); if(!S.mi.data) await miLoad(); const E=S.mi.data?.employers||[], is=(x,n)=>String(x||"").toLowerCase()===String(n||"").toLowerCase();
    const emp=E.find(x=>is(x.name,p.name))||E.find(x=>p.faction&&(is(x.faction,p.faction)||is(x.name,p.faction)));
    if(emp){ S.mi.sel=miKey(emp); S.mi.etab="contracts"; S.mi.cf="all"; S.mi.open=null; } else toast(`${p.name} isn't in the Missions list`);
    document.querySelector('.tab[data-tab="missions"]')?.click(); } });
document.addEventListener("change",e=>{ const s=e.target.closest?.("#cpv [data-cpvtrack]"); if(!s||!S.cpv) return; S.cpv.track[s.closest(".cpv-form").dataset.f]=s.value; cpvRender(); });
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&$("cpv")){ e.stopPropagation(); cpvClose(); } },true);
addEventListener("resize",cpvPlace);
