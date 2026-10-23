# 외부 보관용 복구 백업

Drive 읽기용 JSON/Markdown은 서버 전체 복구 백업과 다르다. 복구 사본에는 SQLite 본체·대기열·자산·검색 인덱스를 담고, 필요할 때 서버 설정과 Android 서명 키 및 Git 소스 묶음을 추가한다. 이 기능은 새 저장 위치로 파일을 준비하며 외부 업로드를 자동으로 실행하지 않는다.

`local-recovery.mjs`는 검증된 스냅샷을 AES-256-GCM으로 암호화한다. 파일 전체를 메모리에 올리지 않고 스트림으로 처리한다. 매번 새 32바이트 복구 키와 nonce를 생성하며, 키는 별도 파일로만 저장한다. 파일 내용·파일 목록은 암호화된다. 복구 키를 분실하면 아카이브를 복원할 수 없다.

## 준비

```powershell
node scripts/local-backup.mjs create
git bundle create .local/backups/source.bundle --all
git bundle verify .local/backups/source.bundle
node scripts/local-recovery.mjs seal SNAPSHOT .local/backups/recovery.mykeep .local/recovery-keys/recovery.key --with-secrets . --source-bundle .local/backups/source.bundle
```

`SNAPSHOT`에는 첫 명령이 출력한 검증된 스냅샷 경로를 사용한다. 아카이브와 키의 부모 폴더는 먼저 만든다. 기존 출력 파일은 덮어쓰지 않는다. `--with-secrets .`는 현재 프로젝트의 `.env.local`, Android 서명용 JKS와 인증정보 JSON을 암호화된 아카이브에 넣는 명시적 옵션이다. 비밀 파일은 Git에 추가하거나 채팅에 붙이지 않는다. 키는 아카이브와 다른 신뢰할 수 있는 보관 장소에 별도로 복사해야 노트북 분실에도 복구할 수 있다. 같은 노트북에만 남겨 둔 키로는 외부 복구 준비가 끝난 것이 아니다.

## 복원 검증

```powershell
node scripts/local-recovery.mjs restore DOWNLOADED_ARCHIVE NEW_DIRECTORY RECOVERY_KEY
git bundle verify NEW_DIRECTORY/recovery/source.bundle
```

복원은 반드시 새 폴더로 수행한다. GCM 인증을 통과한 후에만 파일 경로를 처리하고, 파일 크기·SHA-256·DB 무결성·스냅샷 전체 목록을 다시 검증한다. 잘못된 키, 파일 변조, 잘린 아카이브, 경로 탈출, 기존 폴더 덮어쓰기를 거부한다. 실패한 새 복원 폴더는 제거한다. 실행 중인 서비스나 설정에는 손대지 않는다.

성공한 결과의 `snapshot/data`, `snapshot/meili`는 복구 데이터이며 `recovery/environment.env`에는 기존 인증·Drive 복호화에 필요한 서버 설정이 있다. 새 PC에 소스를 복구한 뒤 환경 파일의 경로·접속 주소를 새 환경에 맞게 검토하고, 앱 서명을 유지하려면 `android-signing.jks`와 `android-credentials.json`을 프로젝트의 `.local/android-signing`으로 복구한다. 복구 파일을 현재 운영 폴더에 자동으로 덮어쓰지 않는다.

외부 보관 완료 조건은 업로드, 별도 다운로드, 내려받은 파일의 실제 복원 검증, 복구 키의 노트북 외 별도 보관까지다. 현재 외부 보관 위치에 대한 사용자 응답을 기다리고 있으므로 로컬에서 암호화·복원 검증이 통과해도 외부 백업 완료로 표시하지 않는다.
