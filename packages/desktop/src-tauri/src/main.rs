// HXF Alvenaria para computador: a janela carrega a interface de packages/web (o cálculo roda todo nela, em
// TypeScript). O lado nativo só oferece as caixas de diálogo e o acesso aos arquivos (plugins dialog e fs).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("falha ao iniciar o HXF Alvenaria");
}
