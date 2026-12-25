import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/")("playwright");
const [,, who, base, ...paths] = process.argv;
const b = await chromium.launch();
for (const [n, vp, dark] of [["d",{width:1360,height:900}],["m",{width:390,height:844}],["dk",{width:1360,height:900},true]]) {
 const c = await b.newContext({ viewport: vp, colorScheme: dark?"dark":"light" }); const p = await c.newPage();
 p.on("console", m => m.type()==="error" && console.log(n, m.text().slice(0,300)));
 if (who!=="-") await c.request.post("http://localhost:3000/api/auth/sign-in/email",{data:{email:who+"@demo.neighborly.test",password:"neighborly-demo"},headers:{origin:"http://localhost:3000"}});
 for (const x of paths) { await p.goto("http://localhost:3000"+x,{waitUntil:"networkidle"}); await p.screenshot({path:`${base}-${x.replace(/\W+/g,"_")}-${n}.png`}); }
}
await b.close();
