# 몰랑이 · 2.5D 말랑 인형 키링

가방에 달고 다니는 말랑한 사람형 인형 키링 캐릭터입니다. 모델은 Blender에서 만들고, 게임 화면에서는 Three.js 툰 셰이딩과 외곽선으로 2D 그림처럼 보이게 합니다.

![돌려 본 모습](blender/renders/turnaround.jpg)

## 바로 보기

`web/dist/index.html` 을 더블 클릭하면 브라우저에서 열립니다 (서버 필요 없음).

- **동작**: 대기, 걷기, 인사, 가방에 매달기(대롱대롱), 꾹 누르기
- **인형을 클릭**하면 꾹 눌렸다가 출렁입니다. 꾹 눌리면 눈을 질끈 감아요.
- **2D 느낌**: 컷 애니메이션(초당 12장), 원근 없는 카메라, 외곽선 두께, 솜털 느낌 조절
- **GLB 파일로 저장**: Blender에서 내보낸 원본 모델을 내려받습니다.

## 의문의 공간 (play.html)

`web/dist/play.html` 을 더블 클릭하면 열립니다. 위에서 인형뽑기 집게가 몰랑이의 체인을 잡고 대롱대롱 내려오다가 집게를 벌려 놓아 줍니다. 몰랑이는 바닥에 꽈당 넘어졌다가, 스스로 일어나 "여긴… 어디지?" 하며 두리번거립니다. 그다음부터 조작할 수 있어요. 착지한 뒤에는 키링 체인이 머리 뒤로 축 늘어져 걸쳐지고, 걸을 때 흔들립니다.

- 휴대폰 터치를 기준으로 만들었어요 (컴퓨터에서는 마우스 클릭으로 똑같이 돼요)
- 바닥을 톡: 그쪽으로 몸을 돌려 확인하고 걸어가서 "뭐할까?" 같은 말을 해요
- 물건을 톡: 다가가서 "이게 뭐지?" 하고 물건마다 다른 말을 해요
- 공을 톡: 다가가서 번갈아 차 보거나, 머리 위로 들어 올려 던져요
- 기운 상자를 톡: 찾아가서 톡톡 두드려 깨고 기운을 받아요
- 문을 톡: 문 앞까지 걸어가요
- 설정 패널의 x1 / x2 버튼: 게임 속도 2배 (선택이 저장돼요)
- 문 열리는 장면: 기운 5개가 다 차면 조작이 잠시 멈추고, 몰랑이가 문 쪽으로 돌아서면 화면이 몰랑이 뒤에서 문을 바라봐요. 문이 열린 뒤 몰랑이가 스스로 걸어 들어가요
- 왼쪽 위 톱니 버튼: 누르면 설정 패널이 펼쳐지고, 다시 누르면 닫혀요 (열림 상태는 저장돼요)
- 마우스로 몰랑이 누르기: 짧게 누르면 꾹 눌렸다 뽀잉, 계속 누르고 있으면 뒤로 밀리다가 꽈당 넘어지고 다시 일어나요
  - 누른 부위마다 반응이 달라요: 머리(쓰담쓰담), 볼(빨개지며 부끄러워함), 배 주머니(간지러워 깔깔), 왼손(손 흔들기), 오른손(하이파이브), 다리(콩콩 뛰기), 키링 고리(대롱대롱 들림), 택(도리도리). 몸통을 계속 누르면 밀리다가 넘어져요
- 오른쪽 아래 멀리 보기 버튼: 누르는 동안 멀리 둘러보기 (문이나 기운을 발견하면 자동으로도 잠깐 줌 아웃해요)

공간마다 기운 5개가 투명한 상자에 담겨 처음부터 한꺼번에 흩어져 있어요. 상자는 바닥의 빛나는 고리와 옅은 빛줄기로 찾을 수 있고, 크기가 제각각인 공(바닥의 약 30%)에 섞여 있어요. 상자를 세 번 두드려 깨면 기운이 몰랑이 주위로 퍼졌다가 회오리처럼 감아 올라 몰랑이를 띄우고, 기운이 사라지면 몰랑이가 뚝 떨어집니다.

3초 넘게 아무것도 누르지 않으면 몰랑이가 가장 가까운 기운 상자를 스스로 찾아가 깹니다. 화면을 누르면 바로 직접 조작으로 돌아옵니다.

효과음은 파일 없이 Web Audio로 합성합니다(`web/src/sfx.js`). 기운 등장, 닿음, 퍼짐, 회오리, 사라짐, 착지 소리가 있고 기운 색마다 음색이 다릅니다. 브라우저 정책 때문에 화면을 한 번 누른 뒤부터 소리가 나요. 왼쪽 위 체크박스로 끌 수 있습니다.

| 기운 | 입자 모양 | 띄우는 높이 | 회오리 속도 |
| --- | --- | --- | --- |
| 분홍 | 하트 | 1.4 | 보통 |
| 하늘 | 비눗방울 | 1.8 | 느리게, 반대로 돎 |
| 노랑 | 별 | 1.2 | 아주 빠르게 |
| 초록 | 잎 | 1.6 | 조금 빠르게, 반대로 돎 |
| 보라 | 다이아몬드 | 2.1 | 보통 |

### 방치형 진행

문은 늘 화면 가운데 정면에 있고, 문 위에 빈 기운 칸 5개가 있어요. 기운을 하나 얻을 때마다 화면이 잠깐 문을 비추며 그 색으로 칸이 채워지고, 5개가 다 차면 문이 열립니다. 문으로 들어가면 새 공간으로 떨어지고, 거기서 다시 기운 5개를 모읍니다. 손을 놓아 두면 몰랑이가 기운 모으기부터 문 들어가기까지 혼자 계속 진행해요. 지금 공간 번호는 브라우저에 저장돼서 다시 열어도 이어집니다.

공간은 보랏빛 의문의 공간, 노을 사막, 깊은 바다, 구름 위 하늘, 반딧불 숲, 사탕 나라, 눈 내리는 밤 순서로 바뀝니다. 한 바퀴를 돌면 색조를 바꾼 "낯선" 공간으로 계속 이어져요. 공간마다 하늘색, 안개, 바닥 타일, 소품(선인장, Blender로 만든 해파리, 구름, 나무, 사탕, 눈사람 등), 날리는 입자(모래, 거품, 반딧불, 눈)가 다르고, 상자 위치와 기운 순서도 달라집니다.

바닥에는 줄무늬 공이 굴러다녀요. 몰랑이가 걷다가 부딪히면 통 소리와 함께 데구르르 굴러가고, 세게 차면 통통 튑니다. 몰랑이가 뚝 떨어지면 근처 공들이 밀려나요.

## 폴더 구성

| 경로 | 내용 |
| --- | --- |
| `blender/mollang.blend` | Blender 원본. 뷰포트를 Rendered(EEVEE)로 두면 툰 재질과 외곽선이 보입니다. |
| `blender/build_mollang.py` | 모델 전체를 만드는 스크립트. 색, 비율, 바느질 위치를 여기서 바꿉니다. |
| `blender/export_glb.py` | `.blend` → 게임용 `.glb` 내보내기 (외곽선 끄고, 서브디비전 1단계) |
| `blender/build_jelly.py` | 깊은 바다의 해파리 모델 스크립트 (결과: `blender/jellyfish/`) |
| `blender/build_props.py` | 공간 소품 18종(선물상자, 보석, 도넛, 피라미드, 행성, 수정, 별, 구름, 선인장, 나무, 버섯, 산호, 사탕, 막대사탕, 눈사람, 전나무, 비치볼, 문) 모델 스크립트 (결과: `blender/props/`, 색 슬롯 Prop_c0~c2는 게임에서 공간 색으로 물듦) |
| `blender/toon_materials.py` | 몰랑이와 소품이 함께 쓰는 툰 재질 도우미 |
| `blender/mollang.glb` | 게임용 모델 (약 1.4MB, Y-up, 정면 +Z) |
| `blender/renders/` | 정면, 3/4, 옆, 뒤 렌더 |
| `web/src/character.js` | 툰 재질(펠트 결, 솜털 가장자리), 외곽선, 스프링 움직임 |
| `web/src/main.js` | 뷰어 화면과 버튼 |
| `web/src/play.js` | 의문의 공간: 집게 → 낙하 → 일어나기 → 두리번 → 터치로 이동·물건과 놀기, 기운 상자 깨기, 문 위 기운 칸, 자동 탐색 |
| `web/src/sfx.js` | 에너지 효과음 합성 |
| `web/src/worlds.js` | 공간 테마 7종과 소품 모양 |

## Blender에서 다시 만들기

Blender 5.x 기준입니다.

```bash
cd blender
blender -b -P build_mollang.py -- .          # mollang.blend 다시 생성
blender -b mollang.blend -P export_glb.py -- mollang.glb
cp mollang.glb ../web/src/

# 해파리
blender -b -P build_jelly.py -- jellyfish
blender -b jellyfish/jellyfish.blend -P export_glb.py -- jellyfish/jellyfish.glb Jellyfish
cp jellyfish/jellyfish.glb ../web/src/
blender -b -P build_props.py -- props
blender -b props/props.blend -P export_glb.py -- props/props.glb 'prop_*'
cp props/props.glb ../web/src/
```

## 뷰어 다시 빌드하기

```bash
cd web
npm install
npm run build
```

## 다른 Three.js 게임에서 쓰기

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPlushCharacter } from './character.js';

const gltf = await new GLTFLoader().loadAsync('mollang.glb');
const doll = createPlushCharacter(gltf.scene, { outlineWidth: 2.5, fps: 12 });
scene.add(doll.root);
doll.setResolution(width * pixelRatio, height * pixelRatio); // 외곽선 두께 계산용
// 매 프레임
doll.update(elapsedSeconds);
// doll.setState('idle' | 'walk' | 'wave' | 'hang'); doll.poke();
```

모델 높이는 키링 포함 약 1.6, 인형만 약 1.1 단위입니다. 게임 크기에 맞게 `doll.root.scale` 로 조절하세요.
