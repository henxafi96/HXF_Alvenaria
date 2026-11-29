// HXF Alvenaria para computador: a janela carrega a interface de packages/web (o cálculo roda todo nela, em
// TypeScript). O lado nativo só oferece as caixas de diálogo, o acesso aos arquivos (plugins dialog e fs) e a atualização
// pelos Releases do GitHub (plugins updater e process; o instalador novo é conferido pela chave pública do tauri.conf.json).
//
// Interface de fora (pedido do dono, 29/11/2026, como no HXF_OPD): se a pasta
// Documentos\Projetos Software\HXF_Alvenaria\interface (ou a de HXF_ALVENARIA_INTERFACE) tem uma interface compilada
// com o marcador hxf-interface.json compatível com este executável, a janela usa os arquivos dela em vez dos que vieram
// no instalador. Assim uma revisão da interface (e do cálculo, que roda nela) só pede "Recarregar"; só mudanças aqui,
// no lado nativo, pedem instalador novo. A escolha é refeita a cada carga do index.html, então criar ou apagar a pasta
// vale no próximo recarregamento. HXF_ALVENARIA_INTERFACE=embutida desliga a pasta.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::borrow::Cow;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{Assets, Runtime};

/// versão do lado nativo (comandos, plugins e permissões) que a interface de fora precisa encontrar
/// 2: plugins de atualização (updater e process), 29/11/2026
const NATIVO: u64 = 2;
const MARCADOR: &str = "hxf-interface.json";

/// pasta candidata e se a interface dela está em uso (decidido na última carga do index.html)
struct Estado {
    pasta: Option<PathBuf>,
    ativa: Mutex<bool>,
}

fn pasta_candidata() -> Option<PathBuf> {
    match std::env::var("HXF_ALVENARIA_INTERFACE") {
        Ok(v) if v.trim().eq_ignore_ascii_case("embutida") => None,
        Ok(v) if !v.trim().is_empty() => Some(PathBuf::from(v.trim())),
        _ => dirs::document_dir().map(|d| d.join("Projetos Software").join("HXF_Alvenaria").join("interface")),
    }
}

/// marcador da pasta, se existir e for JSON
fn ler_marcador(pasta: &Path) -> Option<serde_json::Value> {
    serde_json::from_slice(&std::fs::read(pasta.join(MARCADOR)).ok()?).ok()
}

/// a pasta serve: tem index.html e o marcador pede este lado nativo
fn pasta_valida(pasta: &Path) -> bool {
    pasta.join("index.html").is_file()
        && ler_marcador(pasta).and_then(|m| m.get("nativo").and_then(|n| n.as_u64())) == Some(NATIVO)
}

/// caminho do arquivo pedido dentro da pasta, sem sair dela (nada de "..", raiz ou unidade)
fn dentro_da_pasta(pasta: &Path, chave: &str) -> Option<PathBuf> {
    let rel = Path::new(chave.trim_start_matches('/'));
    if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return None;
    }
    Some(pasta.join(rel))
}

struct InterfaceComPasta<R: Runtime> {
    estado: Arc<Estado>,
    embutida: Box<dyn Assets<R>>,
}

impl<R: Runtime> Assets<R> for InterfaceComPasta<R> {
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        if let Some(pasta) = &self.estado.pasta {
            let mut ativa = self.estado.ativa.lock().unwrap_or_else(|e| e.into_inner());
            if key.as_ref().trim_start_matches('/') == "index.html" {
                *ativa = pasta_valida(pasta);
            }
            if *ativa {
                if let Some(arq) = dentro_da_pasta(pasta, key.as_ref()) {
                    if let Ok(bytes) = std::fs::read(arq) {
                        return Some(Cow::Owned(bytes));
                    }
                }
            }
        }
        self.embutida.get(key)
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.embutida.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.embutida.csp_hashes(html_path)
    }
}

/// de onde veio a interface carregada e o marcador que está na pasta agora (a interface compara com o próprio)
#[tauri::command]
fn interface_info(estado: tauri::State<'_, Arc<Estado>>) -> serde_json::Value {
    let ativa = *estado.ativa.lock().unwrap_or_else(|e| e.into_inner());
    let pasta = estado.pasta.as_ref();
    serde_json::json!({
        "origem": if ativa { "pasta" } else { "embutida" },
        "pasta": pasta.map(|p| p.to_string_lossy().into_owned()),
        "valida": pasta.map(|p| pasta_valida(p)).unwrap_or(false),
        "marcador": pasta.and_then(|p| ler_marcador(p)),
        "nativo": NATIVO,
        "versao": env!("CARGO_PKG_VERSION"),
    })
}

fn main() {
    let estado = Arc::new(Estado { pasta: pasta_candidata(), ativa: Mutex::new(false) });
    let mut contexto = tauri::generate_context!();
    let embutida = contexto.set_assets(Box::new(EmbutidaVazia));
    contexto.set_assets(Box::new(InterfaceComPasta { estado: estado.clone(), embutida }));
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(estado)
        .invoke_handler(tauri::generate_handler![interface_info])
        .run(contexto)
        .expect("falha ao iniciar o HXF Alvenaria");
}

/// troca temporária para tirar as assets embutidas do contexto (set_assets devolve as anteriores)
struct EmbutidaVazia;
impl<R: Runtime> Assets<R> for EmbutidaVazia {
    fn get(&self, _key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}
