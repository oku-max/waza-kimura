# WAZA KIMURA 検索辞書

検索が引く表はこれ1枚だけです（`js/tag-master.js` の `SEARCH_DICT`）。

**全 169 行（書き方は延べ 593 通り）**

- **1行＝同じもの。** 先頭が代表表記、その後ろは同じものの別の書き方（日本語・英語・略称）
- 打った語がこの行のどれかに一致すると、**同じ行の全部の書き方で**タイトル・チャンネル・プレイリスト・タグ・メモを探します
- 別の技・上位/下位・分類のキーワードは入れていません（「ロングステップ」でデラヒーバは出ない）
- 全角/半角・カタカナ/ひらがな・長音・区切り・英語の複数形は、辞書に書かなくても吸収されます

> このファイルは `node tools/search-dict-md.mjs` で作り直します。手で書き換えない。

## ガード（下のポジション）

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 1 | **クローズドガード** | closed guard / closed / クロガ / フルガード / full guard |
| 2 | **オープンガード** | open guard / オープン |
| 3 | **ハーフガード** | half guard / half / ハーフ |
| 4 | **ディープハーフ** | deep half guard / deep half / ディープ |
| 5 | **リバースハーフガード** | reverse half guard / reverse half / リバースハーフ |
| 6 | **ハーフバタフライ** | half butterfly / ハーフバタフライガード |
| 7 | **ニーシールド** | knee shield / z guard / z-guard / Zガード / ニーシールドハーフ |
| 8 | **ロックダウン** | lockdown / lock down |
| 9 | **アンダーフックハーフ** | underhook half / 脇差し |
| 10 | **シングルレッグハーフ** | single leg half |
| 11 | **バタフライガード** | butterfly guard / butterfly / バタフラ |
| 12 | **デラヒーバ** | de la riva / dlr / de la riva guard / デラヒバ / デラヒーバガード |
| 13 | **リバースデラヒーバ** | reverse de la riva / rdlr / reverse dlr / リバデラ |
| 14 | **デラヒーバX** | de la riva x / dlx / デラエックス |
| 15 | **Xガード** | x guard / x-guard / エックスガード |
| 16 | **SLX** | single leg x / シングルレッグX / シングルレッグXガード / single x / ワンレッグX |
| 17 | **Kガード** | k guard / k-guard / ケーガード |
| 18 | **50/50** | 50-50 / 5050 / フィフティフィフティ / fifty fifty |
| 19 | **スパイダーガード** | spider guard / spider / スパイダ |
| 20 | **インバーテッドスパイダー** | inverted spider |
| 21 | **ラッソーガード** | lasso guard / lasso / ラッソ / ラッソー |
| 22 | **シャローラッソー** | shallow lasso |
| 23 | **片襟片袖** | collar sleeve / collar and sleeve / collar sleeve guard / カラースリーブ |
| 24 | **ラペルガード** | lapel guard / lapel / ラペル |
| 25 | **ワームガード** | worm guard |
| 26 | **スクイッドガード** | squid guard |
| 27 | **グッバーガード** | gubber guard |
| 28 | **ラバーガード** | rubber guard |
| 29 | **ミッションコントロール** | mission control |
| 30 | **シッティングガード** | seated guard / sitting guard / sit up guard / シットアップガード |
| 31 | **シングルレッグガード** | single leg guard |
| 32 | **インバーテッド** | inverted guard / inverted / トルネードガード / tornado guard |
| 33 | **オクトパスガード** | octopus guard / octopus |
| 34 | **クォーターガード** | quarter guard |
| 35 | **タートル** | turtle / turtle position / 亀 / 亀ポジション |

## 上のポジション・コントロール

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 36 | **マウント** | mount / full mount / マウントポジション / 縦四方固め |
| 37 | **サイドコントロール** | side control / side mount / サイドポジション / 横四方固め |
| 38 | **ノースサウス** | north south / north-south / ノースサウスポジション |
| 39 | **袈裟固め** | kesa gatame / kesagatame / scarf hold / ケサガタメ |
| 40 | **ニーオンベリー** | knee on belly / knee ride / kneeride / ニーオンザベリー / 膝乗り |
| 41 | **バックコントロール** | back control / back mount / rear mount / バックマウント |
| 42 | **ボディトライアングル** | body triangle |
| 43 | **クルシフィックス** | crucifix |
| 44 | **フロントヘッドロック** | front headlock / front head lock |
| 45 | **クロスフェイス** | cross face / crossface |
| 46 | **アンダーフック** | underhook / under hook |
| 47 | **オーバーフック** | overhook / over hook |
| 48 | **ヘッドクォーター** | headquarters / head quarters / ヘッドクォーターズ / ヘッドクオーター |

## パスガード

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 49 | **パスガード** | guard pass / guard passing / ガードパス |
| 50 | **ニーカット** | knee cut / knee slice / knee slide / knee through / cross knee / cross knee pass / ニースライス / ニースルー / クロスニー |
| 51 | **レッグドラッグ** | leg drag / legdrag |
| 52 | **トレアドール** | toreando / torreando / toreada / bullfighter pass / トレアンド / ブルファイターパス |
| 53 | **ロングステップ** | long step / long step pass / longstep / ロングステップパス |
| 54 | **スマッシュパス** | smash pass / スマッシュ |
| 55 | **スタックパス** | stack pass / スタック |
| 56 | **ダブルアンダーパス** | double under pass / double unders / ダブルアンダー |
| 57 | **オーバーアンダー** | over under pass / over-under pass / オーバーアンダーパス |
| 58 | **ボディロックパス** | body lock pass / bodylock pass |
| 59 | **サンパウロパス** | sao paulo pass / sao paulo |
| 60 | **Xパス** | x pass / x-pass / エックスパス |
| 61 | **レッグウィーブ** | leg weave / leg weave pass |
| 62 | **フォールディングパス** | folding pass |
| 63 | **バックステップ** | back step / backstep |
| 64 | **フロートパス** | float pass / floating pass / フローティングパス |

## スイープ・リバーサル

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 65 | **スイープ** | sweep / sweeps |
| 66 | **シザースイープ** | scissor sweep |
| 67 | **ヒップバンプスイープ** | hip bump / ヒップバンプ |
| 68 | **フラワースイープ** | flower sweep / pendulum sweep / ペンデュラムスイープ |
| 69 | **バタフライスイープ** | butterfly sweep / elevator sweep / エレベータースイープ |
| 70 | **トルネードスイープ** | tornado sweep |
| 71 | **オーバーヘッドスイープ** | overhead sweep / balloon sweep / バルーンスイープ |
| 72 | **マッスルスイープ** | muscle sweep |
| 73 | **ジョンウェインスイープ** | john wayne sweep / ジョンワインスイープ |
| 74 | **トライポッドスイープ** | tripod sweep |
| 75 | **シックルスイープ** | sickle sweep |
| 76 | **ウェイタースイープ** | waiter sweep |
| 77 | **ベリンボロ** | berimbolo |
| 78 | **リバースベリンボロ** | reverse berimbolo |
| 79 | **クラブライド** | crab ride |
| 80 | **キスオブザドラゴン** | kiss of the dragon |
| 81 | **ベイビーボロ** | baby bolo / ベビーボロ |
| 82 | **バックロール** | back roll / backroll |

## 極め（絞め・関節）

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 83 | **サブミッション** | submission / submissions / サブミ |
| 84 | **アームバー** | armbar / arm bar / juji gatame / 腕十字 |
| 85 | **三角絞め** | triangle choke / triangle / 三角締め / トライアングル |
| 86 | **リアトライアングル** | rear triangle / back triangle / バックトライアングル |
| 87 | **サイドトライアングル** | side triangle |
| 88 | **モノプラッタ** | monoplata |
| 89 | **オモプラッタ** | omoplata / オモプラータ |
| 90 | **キムラ** | kimura / 腕緘 / 腕がらみ |
| 91 | **アメリカーナ** | americana |
| 92 | **肩固め** | kata gatame / katagatame / arm triangle / head and arm choke / アームトライアングル |
| 93 | **ギロチン** | guillotine |
| 94 | **アームインギロチン** | arm in guillotine / arm-in guillotine |
| 95 | **ブラボーチョーク** | bravo choke |
| 96 | **ダース** | darce / d'arce |
| 97 | **アナコンダ** | anaconda |
| 98 | **ジャパニーズネクタイ** | japanese necktie |
| 99 | **ペルビアンネクタイ** | peruvian necktie |
| 100 | **リアネイキドチョーク** | rear naked choke / rnc / mata leao / 裸絞め / 裸絞 / リアネイキド / マタレオン |
| 101 | **ボーアンドアロー** | bow and arrow / 弓矢絞め |
| 102 | **クロスチョーク** | cross choke / cross collar choke / 十字絞め |
| 103 | **ループチョーク** | loop choke |
| 104 | **エゼキエル** | ezekiel / ezequiel / 袖車 |
| 105 | **ベースボールチョーク** | baseball choke / baseball bat choke / ベースボールバットチョーク |
| 106 | **ペーパーカッター** | paper cutter |
| 107 | **ノースサウスチョーク** | north south choke |
| 108 | **ショートチョーク** | short choke |
| 109 | **ラペルチョーク** | lapel choke |
| 110 | **ゴゴプラッタ** | gogoplata |
| 111 | **ツイスター** | twister |
| 112 | **ネッククランク** | neck crank / ネックロック |
| 113 | **リストロック** | wrist lock / wristlock / 手首関節 |
| 114 | **バイセップスライサー** | bicep slicer / biceps slicer / bicep crush / バイセップススライサー |
| 115 | **カーフスライサー** | calf slicer / calf crush / カーフクラッシュ |
| 116 | **バナナスプリット** | banana split |
| 117 | **エレクトリックチェア** | electric chair |

## レッグロック（足関節）

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 118 | **レッグロック** | leg lock / leglock / 足関節 / アシカン |
| 119 | **ヒールフック** | heel hook / heelhook |
| 120 | **インサイドヒールフック** | inside heel hook / inside heelhook / インサイドヒール |
| 121 | **アウトサイドヒールフック** | outside heel hook / outside heelhook / アウトサイドヒール |
| 122 | **ニーバー** | kneebar / knee bar / 膝十字 |
| 123 | **トーホールド** | toe hold / toehold |
| 124 | **アンクルロック** | ankle lock / straight ankle / footlock / foot lock / achilles lock / フットロック / アキレス腱固め |
| 125 | **エスティマロック** | estima lock / estima |
| 126 | **サドル** | saddle / 411 / 4-11 / inside sankaku / インサイドサンカク / honey hole / ハニーホール |
| 127 | **アシガラミ** | ashi garami / ashigarami / 足絡み |

## エスケープ・ディフェンス

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 128 | **エスケープ** | escape / escapes |
| 129 | **エルボーエスケープ** | elbow escape / knee elbow escape / エルボーニーエスケープ |
| 130 | **ヒップエスケープ** | hip escape / shrimping / shrimp escape |
| 131 | **ブリッジアンドロール** | bridge and roll / upa / ブリッジ＆ロール / ウパ |
| 132 | **グランビーロール** | granby roll / granby / グランビー |
| 133 | **ヒッチハイカーエスケープ** | hitchhiker escape |
| 134 | **テクニカルスタンドアップ** | technical stand up / technical standup / テクニカルリフト |
| 135 | **ガードリテンション** | guard retention / retention / リテンション |
| 136 | **ガードリカバリー** | guard recovery |
| 137 | **フレーム** | frame / framing / フレーミング |
| 138 | **スプロール** | sprawl |

## テイクダウン・立ち技

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 139 | **テイクダウン** | takedown / takedowns |
| 140 | **スタンディング** | standing / stand up / 立ち技 |
| 141 | **引き込み** | guard pull / pull guard / pulling guard / プルガード |
| 142 | **シングルレッグタックル** | single leg takedown / single leg tackle / 片足タックル |
| 143 | **ダブルレッグ** | double leg takedown / 両足タックル |
| 144 | **ハイクラッチ** | high crotch |
| 145 | **ニーピック** | knee pick |
| 146 | **アンクルピック** | ankle pick |
| 147 | **アームドラッグ** | arm drag / armdrag |
| 148 | **カラードラッグ** | collar drag / 襟ドラッグ |
| 149 | **スナップダウン** | snap down / snapdown |
| 150 | **ダックアンダー** | duck under / duckunder |
| 151 | **ロシアンタイ** | russian tie / two on one |
| 152 | **スープレックス** | suplex |
| 153 | **内股** | uchi mata / uchimata |
| 154 | **大外刈り** | osoto gari / osotogari / 大外刈 |
| 155 | **大内刈り** | ouchi gari / ouchigari / 大内刈 |
| 156 | **小内刈り** | kouchi gari / kouchigari / 小内刈 |
| 157 | **背負投** | seoi nage / seoinage / 背負い投げ |
| 158 | **一本背負い** | ippon seoi nage / ippon seoinage / 一本背負 |
| 159 | **巴投げ** | tomoe nage / tomoenage / 巴投 |
| 160 | **払腰** | harai goshi / haraigoshi / 払い腰 |
| 161 | **体落** | tai otoshi / taiotoshi / 体落とし |
| 162 | **肩車** | kata guruma / fireman carry / fireman's carry / ファイヤーマンズキャリー |

## そのほかよく使う言葉

| # | 代表表記 | 同じものの別の書き方 |
|---|---|---|
| 163 | **バックテイク** | back take / taking the back / バックを取る |
| 164 | **スクランブル** | scramble |
| 165 | **シートベルト** | seatbelt / seat belt |
| 166 | **コンバットベース** | combat base |
| 167 | **パンツグリップ** | pants grip |
| 168 | **グリップブレイク** | grip break / grip breaking / グリップブレイキング / グリップカット / grip cut |
| 169 | **ノーギ** | no gi / nogi / no-gi / ノーギー |
