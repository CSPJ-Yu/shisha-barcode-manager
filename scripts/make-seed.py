# 移行用データ(JSON)から D1 用の seed.sql を作る: python3 scripts/make-seed.py seed-data.json > seed.sql
# 在庫データはこのリポジトリ(公開)には入れない
import json, sys, os
d = json.load(open(sys.argv[1], encoding='utf8'))
q = lambda s: "'" + str(s).replace("'", "''") + "'"
CAT = {'nic': 'shisha', 'non': 'shisha', 'dark': 'shisha', 'sup': 'supply'}
NOW = 1796600000000
out = ['DELETE FROM logs;', 'DELETE FROM items;']
for id_, kind, jan, brand, name, stock, order in d['items']:
    out.append("INSERT INTO items (id,store,category,kind,jan,brand,name,stock,sort_order,updated_at) VALUES (%s,'OakBar',%s,%s,%s,%s,%s,%d,%s,%d);"
               % (q(id_), q(CAT[kind]), q(kind), q(jan), q(brand), q(name), stock, order, NOW))
for item_id, jan, brand, name, kind, delta, after, at in sorted(d['logs'], key=lambda r: r[7]):
    out.append("INSERT INTO logs (item_id,jan,brand,name,store,kind,delta,stock_after,at) VALUES (%s,%s,%s,%s,'OakBar',%s,%d,%d,%d);"
               % (q(item_id), q(jan), q(brand), q(name), q(kind), delta, after, at))
sys.stdout.write('\n'.join(out) + '\n')
