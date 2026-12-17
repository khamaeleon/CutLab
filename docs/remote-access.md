# 원격 접속 설정 안내

내 Mac에서 돌아가는 CutLab을 인터넷에서 `https://cutlab.내도메인.com` 으로 열고, 나와 친구 1~2명이 각자 분리된 데이터로 쓰게 하는 방법이에요. Cloudflare Tunnel(터널)이 내 Mac과 Cloudflare를 이어 주고, Cloudflare Access가 로그인한 사람만 들여보내요. 서버는 계속 `127.0.0.1`에서만 듣기 때문에 공유기 포트를 열 필요가 없어요.

> Cloudflare 화면의 메뉴 이름은 가끔 바뀌어요. 아래 이름과 다르면 비슷한 이름의 메뉴를 찾아 주세요. 예시 값(`cutlab.내도메인.com` 등)은 꼭 본인 값으로 바꿔요.

## 준비물

- Cloudflare 계정(무료 플랜이면 충분해요)
- 내가 가진 도메인(Cloudflare에서 관리하게 만들 거예요)
- 항상 켜 둘 Mac(이 저장소가 설치된 곳)

## 1. 도메인을 Cloudflare에 연결

1. Cloudflare 대시보드에서 **도메인 추가**(Add a domain)를 눌러 내 도메인을 입력해요.
2. Free 플랜을 고르고, 안내하는 **네임서버 2개**를 도메인을 산 곳(등록 기관)의 네임서버 설정에 붙여 넣어요.
3. 대시보드에서 도메인 상태가 **활성**(Active)이 될 때까지 기다려요(몇 분~몇 시간).

이미 Cloudflare에 연결된 도메인이면 건너뛰어요.

## 2. cloudflared 설치

터미널에서:

```
brew install cloudflared
```

## 3. 터널 만들기

1. Cloudflare 대시보드 왼쪽에서 **Zero Trust**(또는 Cloudflare One)로 들어가요. 처음이면 팀 이름을 정하고 무료 플랜을 골라요(**Team domain**이 `팀이름.cloudflareaccess.com` 으로 만들어져요).
2. **네트워크(Networks) → 터널(Tunnels) → 터널 만들기**. 종류는 **Cloudflared**, 이름은 `cutlab` 처럼 편한 걸로 해요.
3. 화면에 나오는 설치 명령은 **4단계 이후(8번)** 에 쓸 거예요. 지금은 명령 중 `--token` 뒤의 긴 값(터널 토큰)이 어디 있는지만 알아 두세요. 이 값은 비밀번호처럼 다뤄요.
4. **공개 호스트 이름**(Public hostname)을 추가해요.
   - 서브도메인: `cutlab`, 도메인: `내도메인.com` (합쳐서 `cutlab.내도메인.com`)
   - 서비스 유형: `HTTP`, URL: `http://127.0.0.1:5178`
5. 저장해요.

## 4. Access 앱 만들기(로그인할 사람 제한)

터널만 만들면 주소를 아는 누구나 들어올 수 있어요. 반드시 Access로 막아요.

1. Zero Trust에서 **Access → 애플리케이션(Applications) → 애플리케이션 추가**, 종류는 **셀프 호스팅**(Self-hosted).
2. 이름은 `cutlab`, 도메인은 `cutlab.내도메인.com`.
3. **정책**(Policy)을 만들어요. 동작은 **허용**(Allow), 규칙은 **이메일**(Emails)이 다음 중 하나 → 내 이메일과 친구 이메일을 모두 넣어요.
4. 로그인 방법은 기본(이메일 일회용 코드)으로 충분해요. 구글 계정으로 로그인하게 하려면 Zero Trust 설정의 로그인 방법에서 Google을 추가해요.
5. 저장한 뒤 애플리케이션 상세(개요, Overview)에서 **Application Audience (AUD) Tag**를 복사해 둬요.

## 5. `.env` 설정

저장소 폴더의 `.env`(없으면 `.env.example`을 복사해서 만들어요)에 아래 값을 넣어요. `.env`는 커밋하지 않아요.

```
CUTLAB_OWNER_EMAIL=내이메일@example.com
CUTLAB_USERS=친구1@example.com,친구2@example.com
CF_ACCESS_TEAM_DOMAIN=팀이름.cloudflareaccess.com
CF_ACCESS_AUD=4단계에서 복사한 AUD 태그
PUBLIC_URL=https://cutlab.내도메인.com
```

- `CUTLAB_OWNER_EMAIL`: 이 이메일로 들어오면 주인이에요. Mac 앞에서 `http://127.0.0.1:5178` 로 접속할 때도 주인이에요.
- `CUTLAB_USERS`: 친구 이메일(쉼표로 구분). 4단계 Access 정책에는 있어도 여기 없으면 CutLab이 403으로 막아요.
- `CF_ACCESS_TEAM_DOMAIN` 또는 `CF_ACCESS_AUD`를 비워 두면 외부에서 오는 요청은 모두 401로 막혀요(안전한 쪽).

## 6. 구글 콘솔 설정(YouTube 업로드를 쓸 때)

[Google Cloud 콘솔](https://console.cloud.google.com/)의 **API 및 서비스 → 사용자 인증 정보**에서 만든 OAuth 클라이언트(웹 애플리케이션)를 열어요.

1. **승인된 리디렉션 URI**에 두 개 모두 등록해요.
   - `http://127.0.0.1:5178/api/youtube/callback` (Mac 앞에서 쓸 때)
   - `https://cutlab.내도메인.com/api/youtube/callback` (원격에서 쓸 때)
2. **OAuth 동의 화면**의 게시 상태를 **프로덕션**(In production)으로 바꿔요. "테스트" 상태에서는 토큰이 7일마다 만료돼요.
3. 테스트 상태로 두기로 했다면 **테스트 사용자**에 친구의 구글 계정도 추가해야 해요.
4. 친구는 CutLab 설정에서 **자기 구글 계정**으로 YouTube를 연결해요. 연결 정보는 친구 폴더에 따로 저장돼요.

## 7. 서버 실행해 보기

```
npm run start
```

`npm run start`는 웹 화면을 빌드한 뒤 서버를 켜요. 서버가 빌드된 화면도 같이 내보내므로 따로 웹 서버가 필요 없어요. Mac에서 `http://127.0.0.1:5178` 이 열리면 정상이에요. 확인했으면 `Ctrl+C`로 꺼요(8~9단계에서 자동 실행으로 바꿔요).

## 8. 터널을 Mac 시작 때 자동 실행

3단계에서 보던 터널 화면의 설치 명령(맥 탭)을 터미널에 그대로 붙여 넣어요. 보통 이런 모양이에요.

```
sudo cloudflared service install <터널 토큰>
```

설치되면 Mac을 켤 때마다 터널이 자동으로 연결돼요. Cloudflare 터널 화면에서 상태가 **정상**(Healthy)으로 바뀌는지 봐요.

## 9. CutLab 서버를 로그인 때 자동 실행(launchd)

Node는 Homebrew로 설치했다고 가정해요(nvm만 쓴다면 plist의 `PATH` 값을 내 환경에 맞게 고쳐야 해요).

1. 먼저 복사해요. 저장소의 원본 파일은 고치지 말고 **복사본**을 고쳐요.

```
mkdir -p ~/Library/LaunchAgents
cp scripts/launchd/com.cutlab.server.plist ~/Library/LaunchAgents/
```

2. `~/Library/LaunchAgents/com.cutlab.server.plist` 를 열어 `/경로/to/CutLab` 을 이 저장소의 실제 경로로(ProgramArguments, WorkingDirectory 두 곳), `/Users/내이름` 을 내 계정 폴더로(로그 경로 두 곳) 바꿔요. 저장소 경로는 저장소 폴더에서 `pwd` 로 알 수 있어요.
3. 불러와요.

```
launchctl load ~/Library/LaunchAgents/com.cutlab.server.plist
```

- 로그: `~/Library/Logs/cutlab.log` (`tail -f ~/Library/Logs/cutlab.log`)
- 껐다 켜기: `launchctl unload ~/Library/LaunchAgents/com.cutlab.server.plist` 후 다시 `load`
- 완전히 지우기: `unload` 한 뒤 `rm ~/Library/LaunchAgents/com.cutlab.server.plist`
- 코드를 고친 뒤에는 `unload` → `load`로 다시 시작해요(시작할 때 웹 화면도 다시 빌드해요).
- 이 방식은 **로그인한 상태**에서 실행돼요. Mac을 재시작한 뒤 한 번은 로그인해 두세요(아래 10번에서 자동 로그인을 켜면 편해요).

## 10. Mac이 꺼지지 않게 설정

**시스템 설정**에서(macOS 버전에 따라 위치가 조금 달라요):

- **디스플레이/배터리/에너지 절약** 쪽의 "디스플레이가 꺼져 있을 때 컴퓨터가 자동으로 잠자기 하지 않도록 방지"를 켜요(데스크톱 Mac은 **잠자기** 항목이에요).
- **정전 후 자동으로 시작**(Start up automatically after a power failure)을 켜요(데스크톱 Mac 기준. 노트북에는 없을 수 있어요).
- 정전 뒤에도 쓰려면 **사용자 및 그룹 → 자동 로그인**을 켜요(보안상 집처럼 안전한 곳에서만).
- 노트북은 덮개를 닫으면 잠자기에 들어가요. 전원을 연결하고 덮개를 열어 두거나 외부 모니터를 쓰세요.

## 11. 잘 되는지 확인

1. 휴대폰에서 **Wi-Fi를 끄고 LTE/5G로** `https://cutlab.내도메인.com` 을 열어요. Access 로그인 화면이 나오고, 내 이메일로 로그인하면 CutLab이 열려야 해요.
2. 로그인한 상태에서 `https://cutlab.내도메인.com/api/me` 를 열어요. 내 계정이면 `{"email":"…","owner":true,"shared":true}` 처럼 나와요.
3. 친구 계정으로 같은 주소를 열면 `"owner":false` 가 나와야 해요. 친구에게는 「내 폴더」, 영상 폴더 설정, 「CapCut 프로젝트로 보내기」가 보이지 않고, 대신 「CapCut용 영상+SRT」를 받아요.
4. 4단계 정책에 없는 이메일로는 로그인이 안 되고, 정책에는 있는데 `CUTLAB_USERS`에 없으면 403이 나와요.

## 알아 둘 점

- **업로드는 50 MB 조각으로 나눠 올려요.** Cloudflare 무료 플랜은 요청 하나가 100 MB까지라서, 큰 영상은 화면이 알아서 나눠 보내요. 느린 회선에서는 오래 걸릴 수 있어요.
- **렌더는 서버 전체에서 한 번에 하나만** 돌아요. 다른 사람이 렌더 중이면 내 작업은 대기열에서 순서를 보여 주며 기다려요. 순서가 오면 자동으로 시작해요.
- **YouTube 업로드 한도는 하루 약 6편**이에요. 구글 클라우드 프로젝트 하나(내 것)의 할당량을 나와 친구가 함께 쓰기 때문에, 합쳐서 계산돼요.
- **데이터는 사람별로 분리돼요.** 내 데이터는 `CUTLAB_HOME`(기본 `~/ShortsMaker`) 그대로, 친구는 `CUTLAB_HOME/users/<이메일 기반 이름>/` 에 저장돼요.
- Mac이 꺼지거나 인터넷이 끊기면 원격 접속도 안 돼요. 터널과 서버 둘 중 하나만 꺼져도 접속이 안 되니, 문제가 있으면 `~/Library/Logs/cutlab.log` 와 Cloudflare 터널 상태를 먼저 봐요.
- `.env`와 터널 토큰은 비밀이에요. 남에게 보내거나 커밋하지 않아요.
