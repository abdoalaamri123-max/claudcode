import json,sys,time,urllib.request,urllib.parse
IDX=json.load(open('/tmp/claude-0/s/254864950744/scratchpad/scopus/scopus_idx.json'))
Q=json.load(open(sys.argv[1]))
out={}
for blk,qs in Q.items():
    for q,flt in qs:
        params={'search':q,'filter':'from_publication_date:2022-01-01,type:article|review'+(','+flt if flt else ''),'per_page':'25','mailto':'research-bot@example.org'}
        url='https://api.openalex.org/works?'+urllib.parse.urlencode(params)
        try: r=json.load(urllib.request.urlopen(url,timeout=60))
        except Exception as e: print('FAIL',q,e,file=sys.stderr); continue
        print(blk,'|',q,'|',r['meta']['count'],file=sys.stderr)
        for w in r['results']:
            src=(w.get('primary_location') or {}).get('source') or {}
            issns=[i.replace('-','') for i in (src.get('issn') or [])]
            sc=[IDX[i] for i in issns if i in IDX]
            ii=w.get('abstract_inverted_index') or {}
            pos={p:k for k,v in ii.items() for p in v}
            ab=' '.join(pos[k] for k in sorted(pos))
            rec=out.setdefault(w['id'],{'blocks':set(),'title':w.get('title'),'year':w.get('publication_year'),'doi':w.get('doi'),'venue':src.get('display_name'),'cites':w.get('cited_by_count'),'lang':w.get('language'),'scopus':(sc[0]['status']+' '+sc[0]['coverage']) if sc else '-','abs':ab[:1500],'au':', '.join(a['author']['display_name'] for a in w.get('authorships',[])[:3])})
            rec['blocks'].add(blk)
        time.sleep(0.3)
for v in out.values(): v['blocks']=sorted(v['blocks'])
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=0)
print(len(out),file=sys.stderr)
