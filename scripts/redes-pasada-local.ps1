<#
  redes-pasada-local.ps1 — dispara una pasada de «📅 Publicar la cola de redes».

  POR QUÉ EXISTE. El workflow tiene sus crons (cada media hora, de 8:00 a 21:30
  CDMX), pero GitHub los entrega con horas de retraso en este repo: el 23-dic-2026
  la primera pasada programada del día llegó a las 21:00 —cuatro horas después del
  inicio de la ventana— y con eso se quedaron sin salir a su hora los dos resúmenes
  del día y dos publicaciones del Centro. Un retraso así no estorba en la corrida de
  precios (una al día), pero aquí la gracia es justo la hora: el campo `hora` de cada
  publicación solo decide QUÉ saca una pasada cuando una pasada corre.

  QUÉ HACE Y QUÉ NO. Solo toca el timbre: `gh workflow run`. Publicar sigue pasando
  en Actions, que es donde viven los secrets de Meta — aquí no hay ni token ni nada
  que firmar, y por eso esto se puede programar en una máquina de casa sin riesgo.

  NO DUPLICA NINGUNA REGLA. Qué publicación le toca lo decide `toca()` de
  `publicar-redes.mjs` (su día, su `hora`, su estado, en hora de México) y nadie más.
  Aquí no se lee la cola: hacerlo obligaría a reescribir esa misma lógica en
  PowerShell, y dos copias de una regla se separan el día que alguien toca una.

  Los crons de GitHub se quedan como red: si esta máquina está apagada, llegarán
  tarde, pero llegarán. Dos pasadas a la vez no publican dos veces —cada publicación
  se marca `publicada` en cuanto sale, y el `concurrency: datos-comparalo` las pone
  en fila—.

  La ventana se mide en hora de MÉXICO, no en la del reloj de la máquina (que está en
  Mountain Time, una hora menos en invierno y la misma en verano), y por eso se
  convierte aquí en vez de dejarla escrita en la hora de la tarea programada: así no
  se corre sola cuando cambie el horario de verano. Empieza a las 8:00 porque la
  corrida de precios ocupa el candado `datos-comparalo` hasta las ~6:20.
#>
[CmdletBinding()]
param(
  [string]$Repo  = 'alancamachorespaldo-hue/compara.mx',
  [int]   $Tope  = 2,
  [int]   $Pausa = 45,
  [switch]$Forzar,     # salta la ventana horaria, para probar
  [switch]$Simulacro   # dice qué haría y no lanza nada
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$log  = Join-Path $PSScriptRoot '.redes-pasada.log'

function Apunta([string]$t) {
  $linea = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $t
  Write-Host $linea
  Add-Content -Path $log -Value $linea -Encoding UTF8
  # Un cuaderno, no un archivo histórico: lo de hace un mes no dice nada y nadie
  # lo va a vaciar a mano.
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 200KB) {
    $cola = Get-Content $log -Tail 500
    Set-Content -Path $log -Value $cola -Encoding UTF8
  }
}

$mx = [System.TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'Central Standard Time (Mexico)')
$minutos = $mx.Hour * 60 + $mx.Minute
if (-not $Forzar -and ($minutos -lt 480 -or $minutos -gt 1290)) {   # 8:00 – 21:30
  exit 0                                                            # fuera de la ventana: ni una línea de ruido
}

$gh = (Get-Command gh -ErrorAction SilentlyContinue)
if (-not $gh) { Apunta 'ERROR: no encontré gh en el PATH'; exit 1 }

# Una pasada a la vez. El candado de Actions ya las pone en fila, pero encolar una
# detrás de otra solo hace que la cola crezca mientras la primera hace su trabajo.
# (Nada de `--jq`: sus comillas no sobreviven el viaje por PowerShell y jq contesta
# «function not defined». El JSON se lee aquí, que además es más claro.)
$crudo = & gh run list --repo $Repo --workflow redes-cola.yml --limit 5 --json status 2>$null
$enMarcha = 0
if ($LASTEXITCODE -eq 0 -and $crudo) {
  $enMarcha = @($crudo | ConvertFrom-Json | Where-Object { $_.status -ne 'completed' }).Count
}
if ($enMarcha -gt 0) {
  Apunta ("{0} CDMX · ya hay una pasada corriendo, no lanzo otra" -f $mx.ToString('HH:mm'))
  exit 0
}

if ($Simulacro) { Apunta ("{0} CDMX · simulacro: aquí lanzaría la pasada (tope {1})" -f $mx.ToString('HH:mm'), $Tope); exit 0 }

& gh workflow run redes-cola.yml --repo $Repo -f aplicar=true -f ("tope=" + $Tope) -f ("pausa=" + $Pausa)
if ($LASTEXITCODE -ne 0) { Apunta ("ERROR al lanzar la pasada (gh salió con {0})" -f $LASTEXITCODE); exit 1 }
Apunta ("{0} CDMX · pasada lanzada (tope {1})" -f $mx.ToString('HH:mm'), $Tope)
