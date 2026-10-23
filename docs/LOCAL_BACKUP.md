# 노트북 백업과 복원

사용자 요청에 따라 백업은 우선 이 노트북에 저장한다. 기본 위치는 `.local/backups/full/snapshot-날짜/`다. GitHub에는 프로그램 코드만 보관하며, 이 데이터 백업은 올리지 않는다.

## 백업 만들기

저장소 폴더에서 `Backup-Karakeep.cmd`를 실행하거나 다음 명령을 사용한다.

```powershell
node scripts/local-backup.mjs create
```

서비스의 시작·종료·자동 복구와 같은 잠금을 사용해 모든 쓰기 프로세스를 잠시 멈춘다. 데이터베이스, 번역 에셋, 메모, 작업 큐, 로컬 Meilisearch 인덱스를 복사하고 SHA-256과 SQLite 무결성을 검사한다. 성공한 백업만 최종 이름으로 바꾼다. 실패한 `.partial` 폴더는 완료된 백업이 아니다. 백업이 실패해도 원래 실행 중이었다면 서비스를 다시 시작한다. 기존 백업을 덮어쓰거나 자동 삭제하지 않는다.

`Karakeep-Backup-...` 현재 사용자 예약 작업은 로그인 때와 매시간 확인해 마지막 백업이 24시간 이상 지났으면 새 백업을 만든다. 전원·절전·로그인 정책은 변경하지 않는다. 명시적으로 서비스를 종료한 동안에는 자동 백업도 실행하지 않는다.

```powershell
node scripts/backup-autostart.mjs status
node scripts/backup-autostart.mjs run
node scripts/backup-autostart.mjs remove
```

설정·인증 키가 들어 있는 `.env.local`과 실행 파일·로그는 데이터 스냅샷에 넣지 않는다. 재설치에 대비한 설정 사본은 별도로 안전하게 보관해야 한다. 다른 기기로 옮길 때 이 파일을 Git에 추가하지 않는다. 이 도구는 현재의 로컬 에셋·로컬 검색 구성용이며 외부 S3나 별도 검색 서버 구성에서는 실행을 거부한다.

## 검사와 안전한 복원 점검

경로를 실제 백업 폴더로 바꿔 실행한다.

```powershell
node scripts/local-backup.mjs verify ".local/backups/full/snapshot-날짜"
node scripts/local-backup.mjs restore ".local/backups/full/snapshot-날짜" ".local/restored-new"
```

복원 대상은 **아직 존재하지 않는 새 폴더**여야 한다. `data/`, `meili/`, `manifest.json`을 복원하고 다시 검사한다. 운영 중인 데이터나 설정은 자동으로 바꾸지 않는다. 기존 폴더 덮어쓰기, 경로 이탈, 심볼릭 링크·정션, 추가·누락 파일, 체크섬 불일치를 거부한다.

실제 운영 복원이 필요하면 서비스를 종료하고 현재 데이터·설정을 먼저 별도 보존한 뒤, 복원한 `data/`를 `DATA_DIR`로 지정하고 복원한 `meili/`를 실행기가 사용하는 `.local/meili/`에 배치한다. 원래 `.env.local`과 같은 버전의 코드·Meilisearch를 사용해 시작한다. 번역과 검색 데이터가 이미 포함돼 있으므로 원문을 다시 가져오거나 번역할 필요가 없다. 일반 북마크 JSON 가져오기는 지식 노트·계정·검색 인덱스를 되살리는 전체 복원과 다르다.

현재 실제 데이터는 새 폴더로 복원해 파일 동일성과 SQLite 무결성까지 점검했다. 사용자 계정 비밀번호로 복원 서버에 로그인하거나 실제 데이터를 운영 경로로 교체하는 점검은 하지 않았다.

## 코드 이력 별도 보관

정확한 로컬 Git 커밋 이력을 보존하는 번들은 데이터 스냅샷과 별개다.

```powershell
git bundle create ".local/backups/karakeep-code.bundle" --all
git bundle verify ".local/backups/karakeep-code.bundle"
```

개인 GitHub의 `personal` 브랜치는 연결 도구로 동기화한다. 같은 파일 트리인지 SHA로 확인하며, 로컬 커밋 SHA와 원격 커밋 SHA는 다를 수 있다. Git CLI 직접 푸시는 이 PC에서 GitHub 로그인한 뒤 사용할 수 있다.
