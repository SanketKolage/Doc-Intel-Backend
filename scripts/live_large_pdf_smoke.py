"""Run explicitly against a Doc Intel staging origin. No provider calls unless --hosted.
Creates one synthetic test account (account deletion is not implemented) and
removes its synthetic documents/conversations. Requires Python 3.11+ only.
"""
import argparse, urllib.request, urllib.error, http.cookiejar, secrets, json, time, re, concurrent.futures

def pdf_fixture(pages):
    """Small but valid numbered text PDF; unique sentinel facts on early/mid/last page."""
    special={1:"Amber procurement requires approval above 1731 rupees.",
             pages//2:"Cobalt maintenance interval is 47 days.",
             pages:"Violet evacuation drill deadline is 29 June."}
    objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    kids=[]
    for page in range(1,pages+1):
        pageid=len(objs)+1; kids.append(f'{pageid} 0 R')
        line=special.get(page,f'Synthetic handbook section {page}. Routine inspection records are stored for audits.')
        body_lines=[line]+[f"Section {page} item {n}: routine audit records are retained and reviewed by the operations team." for n in range(1,13)]
        stream=("BT /F1 10 Tf 40 740 Td 14 TL "+" T* ".join(f"({x}) Tj" for x in body_lines)+" ET").encode()
        objs += [f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {pageid+1} 0 R >>'.encode(),
                 b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream']
    objs[1]=f'<< /Type /Pages /Count {pages} /Kids [{" ".join(kids)}] >>'.encode()
    pdf=b'%PDF-1.4\n'; offsets=[0]
    for i,obj in enumerate(objs,1):
        offsets.append(len(pdf)); pdf+=f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n'
    xref=len(pdf); pdf+=f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    for offset in offsets[1:]:pdf+=f'{offset:010} 00000 n \n'.encode()
    return pdf+f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()

def scanned_fixture(pages=4):
    """Image-only PDF with no text layer; Pillow needed only for this fixture."""
    from PIL import Image, ImageDraw, ImageFont
    import io
    font=ImageFont.truetype("DejaVuSans.ttf", 32)
    special={1:"Amber procurement requires approval above 1731 rupees.",
             pages//2:"Cobalt maintenance interval is 47 days.",
             pages:"Violet evacuation drill deadline is 29 June."}
    images=[]
    for page in range(1,pages+1):
        im=Image.new("RGB",(1200,1600),"white")
        draw=ImageDraw.Draw(im)
        draw.text((60,100),special.get(page,"Synthetic policy document."),font=font,fill="black")
        draw.text((60,180),"Records are retained for routine review.",font=font,fill="black")
        images.append(im)
    buf=io.BytesIO()
    images[0].save(buf,format="PDF",save_all=True,append_images=images[1:],resolution=144)
    return buf.getvalue()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('origin');ap.add_argument('--pages',type=int,default=320);ap.add_argument('--hosted',action='store_true');ap.add_argument('--scanned',action='store_true');ap.add_argument('--rounds',type=int,default=1);p=ap.parse_args()
    if not p.origin.startswith('https://') or not (4<=p.pages<=12 if p.scanned else 10<=p.pages<=500):ap.error('HTTPS staging origin; 4–12 scanned or 10–500 text pages required')
    if not 1<=p.rounds<=4:ap.error('1–4 query rounds allowed')
    base=p.origin.rstrip('/'); token=None; doc=None; conversations=[]
    def req(path, method='GET', payload=None, data=None, content_type=None, expected=200, auth=True):
        headers={}
        if token and auth:headers['Authorization']='Bearer '+token
        if payload is not None:data=json.dumps(payload).encode();content_type='application/json'
        if content_type:headers['Content-Type']=content_type
        request=urllib.request.Request(base+path,data=data,headers=headers,method=method)
        try:
            with urllib.request.urlopen(request,timeout=150) as r:status=r.status;raw=r.read()
        except urllib.error.HTTPError as e:status=e.code;raw=e.read()
        if status!=expected:raise RuntimeError(f'{method} {path} HTTP {status}, expected {expected}')
        return raw
    def j(*a,**kw):return json.loads(req(*a,**kw))
    def out(msg):print(msg,flush=True)
    def query(phrase,fact,page,hosted=False):
        start=time.monotonic();events={}
        raw=req('/api/chat','POST',{'question':phrase,'mode':'agent','allowExternalModel':hosted,'includeSources':True})
        for block in raw.decode().split('\n\n'):
            m=re.search(r'^event: (.+)\ndata: (.+)$',block,re.M)
            if m:events.setdefault(m[1],[]).append(json.loads(m[2]))
        if events.get('meta'):conversations.append(events['meta'][0]['conversationId'])
        assert 'done' in events and 'error' not in events, 'incomplete chat'
        evidence=events['sources'][0];answer=''.join(x['text'] for x in events['chunk'])
        assert fact in answer and any(s.get('page')==page and fact in s['excerpt'] for s in evidence['sources']),f'incorrect evidence on page {page}'
        assert 'dense_candidates' in evidence['agentTrace'], 'local vector route not exercised'
        out(f'PASS page {page}: {fact}; {time.monotonic()-start:.2f}s; trace={evidence["agentTrace"]}')
        return evidence['agentTrace']
    try:
        token=j('/api/auth/register','POST',{'name':'Synthetic PDF smoke','email':'pdf-'+secrets.token_hex(8)+'@example.invalid','password':'Test9'+secrets.token_urlsafe(20)},expected=201)['data']['accessToken']
        fixture=scanned_fixture(p.pages) if p.scanned else pdf_fixture(p.pages);boundary='docintel'+secrets.token_hex(12)
        body=(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="synthetic-{p.pages}-page-policy.pdf"\r\nContent-Type: application/pdf\r\n\r\n').encode()+fixture+f'\r\n--{boundary}--\r\n'.encode()
        start=time.monotonic();doc=j('/api/documents','POST',data=body,content_type='multipart/form-data; boundary='+boundary,expected=202)['data']['document']['_id'];out(f'PASS upload {p.pages} pages, {len(fixture)} bytes')
        while time.monotonic()-start<180:
            d=j('/api/documents/'+doc)['data']['document']
            if d['status']=='completed':break
            if d['status']=='failed':raise RuntimeError('PDF ingestion failed')
            time.sleep(3)
        else:raise RuntimeError('PDF ingestion timed out')
        out(f'PASS PDF ingested: {d.get("chunkCount")} chunks in {time.monotonic()-start:.2f}s')
        assert req('/api/documents/'+doc+'/download')==fixture;out('PASS byte-exact PDF download')
        cases=[('Amber procurement approval threshold','1731',1),('Cobalt maintenance interval','47',p.pages//2),('Violet evacuation drill deadline','29 June',p.pages)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            for _ in range(p.rounds):
                list(pool.map(lambda c:query(*c),cases))
        if p.hosted:
            trace=query(*cases[1],hosted=True)
            if 'verified_model_response' not in trace:raise RuntimeError('Hosted inference did not pass verification (fallback was used)')
            out('PASS live verified OpenRouter inference')
    finally:
        if token:
            for cid in conversations:
                try:req('/api/conversations/'+cid,'DELETE')
                except Exception as e:out('Conversation cleanup failed: '+str(e))
            if doc:
                try:req('/api/documents/'+doc,'DELETE');out('PASS cleanup')
                except Exception as e:out('PDF cleanup failed: '+str(e))
            try:req('/api/auth/logout','POST',{})
            except Exception:pass
if __name__=='__main__':main()
