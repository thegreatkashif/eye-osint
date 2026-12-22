const {chromium}=require("playwright-core")
const assert=require("node:assert/strict")
;(async()=>{
const browser=await chromium.launch({executablePath:process.env.EYE_TEST_BROWSER||"/usr/bin/google-chrome",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]})
try{
 const page=await browser.newPage({viewport:{width:1520,height:960}})
 page.setDefaultTimeout(40000)
 const errors=[]
 page.on("pageerror",e=>errors.push(String(e)))
 page.on("response",r=>{if(r.status()>=400)console.log(r.url().slice(0,140),r.status())})
 await page.goto(process.env.EYE_TEST_ORIGIN||"http://127.0.0.1:3000")
 await page.getByText("API online").waitFor()
 await page.locator('a[href="/operations"]').first().click()
 const view=page.frameLocator('iframe[title="EYE OSINT Operations"]')
 await view.locator(".event").first().waitFor()
 await view.locator("canvas").first().waitFor()
 assert.equal(await view.locator(".notice").count(),0)
 if(process.env.EYE_SCREENSHOT){
  await page.waitForTimeout(3300)
  await page.screenshot({path:process.env.EYE_SCREENSHOT})
 }
 await view.locator(".event").filter({hasText:"USGS"}).first().click()
 await view.getByText("Save to case",{exact:true}).click()
 await page.getByText(/Observed .*UTC/).first().waitFor()
 if(process.env.EYE_DISPOSABLE_DB==="yes"){
  await page.getByText("Save reference",{exact:true}).click()
  await page.getByText("Open saved evidence →").click()
  await page.waitForURL("**/cases/*#evidence-*")
  await page.locator("dialog[open]").waitFor({state:"hidden"})
  await page.locator("[id^=evidence-]").filter({hasText:/USGS · DEMO/}).first().waitFor()
 }else await page.getByText("Back to operations").click()
 await page.locator('nav a[href="/"]').click()
 await page.getByText("Username search",{exact:true}).click()
 await view.getByText("Check accounts").waitFor()
 assert.deepEqual(errors,[])
 console.log("Integrated workspace, globe, citation and account search passed")
}finally{await browser.close()}
})()
