# Runs connect.js once, headless (no browser window), and saves what it prints to logs\connect-<date>.log.
# The "LinkedIn connect.js weekly" scheduled task starts this file with -IfDue
# (schedule-connect.ps1 creates that task). You can also run it by hand:
#   powershell -ExecutionPolicy Bypass -File run-connect.ps1          run now
#   powershell -ExecutionPolicy Bypass -File run-connect.ps1 -Skip    skip this week's run
#
# A week runs Monday to Sunday, the same week connect.js counts its cap of 200
# invites in. Each week's run is due from Monday 8 PM until the week ends. When
# a run finishes, or you skip one, last_weekly_run.json records that week's
# Monday. With -IfDue the script exits right away unless this week's run is
# still due. The task starts it on Monday at 8 PM and also at every sign-in and
# every wake from sleep, so a run missed while the PC was off or asleep happens
# the next time you use the PC that week. A run that stops with an error (such
# as "Not logged in") stays due and is tried again at those times. A week that
# ends without a run isn't made up later: the next week starts fresh on Monday.
#
# After each run a Windows notification says what happened (-Quiet turns it
# off), and logs\schedule.log gets one line each time the script starts.

param(
  [switch]$IfDue,  # run only if this week's run is still due
  [switch]$Skip,   # mark this week's run as done without running it
  [switch]$Quiet   # don't show a Windows notification
)

# connect.js reads and writes its count files relative to the current folder
Set-Location -Path $PSScriptRoot

# connect.js prints emoji, so read its output as UTF-8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("connect-{0}.log" -f (Get-Date -Format "yyyy-MM-dd"))

function Write-Log($text) {
  Write-Host $text
  Add-Content -Path $logFile -Value $text -Encoding UTF8
}

function Write-ScheduleLog($text) {
  Write-Host $text
  Add-Content -Path (Join-Path $logDir "schedule.log") -Encoding UTF8 `
    -Value ("{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $text)
}

# Shows the notification as Windows PowerShell, so no app has to be registered
function Show-Notification($text) {
  if ($Quiet) { return }
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>LinkedIn invites</text><text>' +
      [Security.SecurityElement]::Escape($text) + '</text></binding></visual></toast>')
    $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show(
      [Windows.UI.Notifications.ToastNotification]::new($xml))
  } catch {
    Write-ScheduleLog "Could not show the notification: $($_.Exception.Message)"
  }
}

# $week is the date of this week's Monday. The week's run is due from Monday
# 8 PM, the time of the weekly trigger in schedule-connect.ps1, so change both
# together.
$now = Get-Date
$monday = $now.Date.AddDays(-(([int]$now.DayOfWeek + 6) % 7))
$week = $monday.ToString("yyyy-MM-dd")
$nextRun = $monday.AddDays(7).AddHours(20).ToString("dddd d MMM, h tt")

$stateFile = Join-Path $PSScriptRoot "last_weekly_run.json"
function Save-WeekDone {
  @{ monday = $week } | ConvertTo-Json | Set-Content -Path $stateFile -Encoding UTF8
}

if ($Skip) {
  Save-WeekDone
  Write-ScheduleLog "Skipped the run for the week of $week by hand."
  exit 0
}

if ($IfDue) {
  if ($now -lt $monday.AddHours(20)) {
    Write-ScheduleLog "Not due yet: the run for the week of $week starts Monday at 8 PM."
    exit 0
  }
  if (Test-Path $stateFile) {
    $doneMonday = (Get-Content -Raw -Path $stateFile | ConvertFrom-Json).monday
    if ($doneMonday -ge $week) {
      Write-ScheduleLog "Not due: the run for the week of $week is done."
      exit 0
    }
  }
}

Write-ScheduleLog "Starting the run for the week of $week (output in logs\$(Split-Path -Leaf $logFile))."
Write-Log ("`n===== Run started {0} =====" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"))

# Right after the PC wakes up the Wi-Fi can take a while, so wait up to 5 minutes
$online = $false
for ($try = 1; $try -le 30; $try++) {
  try {
    [System.Net.Dns]::GetHostAddresses("www.linkedin.com") | Out-Null
    $online = $true
    break
  } catch {
    Start-Sleep -Seconds 10
  }
}
if (-not $online) {
  Write-Log "No internet after 5 minutes - connect.js was not started."
  Write-ScheduleLog "No internet, so the run for the week of $week is still due."
  exit 1
}

# cmd merges node's errors into its normal output, so both reach the log
$output = New-Object System.Collections.Generic.List[string]
cmd /c "node connect.js --headless 2>&1" | ForEach-Object { $output.Add($_); Write-Log $_ }
$exitCode = $LASTEXITCODE

Write-Log ("===== Run ended {0} (exit code {1}) =====" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $exitCode)

# Sum up the run from what connect.js printed. It reports its own errors (such
# as "Not logged in") and still exits with 0, so look for them in its output.
$text = $output -join "`n"
$sent = if ($text -match 'Session complete\. Sent: (\d+)') { $Matches[1] } else { 0 }
$weekDone = $true
if ($exitCode -ne 0) {
  $weekDone = $false
  $summary = "connect.js failed (exit code $exitCode). It tries again at your next sign-in or wake this week."
} elseif ($text -match 'Stopped early due to error: (.+)') {
  $weekDone = $false
  $summary = "Stopped early: $($Matches[1].Trim().TrimEnd('.')). Sent $sent invites. It tries again at your next sign-in or wake this week."
} elseif ($text -match 'Weekly cap already reached') {
  $limit = if ($text -match 'this week[^:]*: \d+/(\d+)') { "$($Matches[1]) " } else { "" }
  $summary = "No invites sent: this week's ${limit}invites (Monday to Sunday) already went out. Next run: $nextRun."
} elseif ($text -match 'Session complete') {
  $summary = "Sent $sent invites."
  # Say why the run stopped early, such as LinkedIn's own limit popup. Stopping
  # at the weekly cap is the normal end of a run.
  if ($text -match 'Stopping: (.+)') {
    $reason = $Matches[1].Trim().TrimEnd('.')
    if ($reason -notmatch '^weekly cap') { $summary += " Stopped: $reason." }
  }
  $summary += " Next run: $nextRun."
} else {
  $summary = "The run finished; see logs\$(Split-Path -Leaf $logFile). Next run: $nextRun."
}

if ($weekDone) {
  Save-WeekDone
  Write-ScheduleLog "Finished the run for the week of $week. $summary"
} else {
  Write-ScheduleLog "The run for the week of $week is still due. $summary"
}
Show-Notification $summary
exit $exitCode
