<?php
require_once __DIR__ . '/registration-mailer.php';

// A verseny felelőseinek e-mail-címei. Az üresen hagyott érték kimarad a címzettlistából.
const ig = 'admin@petofiszeged.hu';
const ighely = 'madaraszviki@gmail.com';
const alsos_felelos = ''; // Kitöltendő: az alsó felelős e-mail-címe.
const felsos_felelos = 'berkorita22@gmail.com';

registration_accept('korcsoport', 'cimlista_proza.csv');
$message1 = '';
$message2 = '';


$to = implode(', ', array_filter([ig, ighely, alsos_felelos, felsos_felelos])); // a felelősök e-mail-címei
$from = $_POST['email']; // this is the sender's Email address

// Tanuló
$vez_nev_tan = $_POST['vez_nev_tan'];
$ker_nev_tan = $_POST['ker_nev_tan'];
$mese_cime = $_POST['mese_cime'];
$iskola_neve = $_POST['iskola_neve'];
$korcsoport = $_POST['korcsoport'];

// Felkészítő pedagógus
$vez_nev_ped = $_POST['vez_nev_ped'];
$ker_nev_ped = $_POST['ker_nev_ped'];

// Kapcsolattartó
$vez_nev_kapcs = $_POST['vez_nev_kapcs'];
$ker_nev_kapcs = $_POST['ker_nev_kapcs'];
$email = $_POST['email'];


$subject = "Új jelentkező | prózamondó verseny";
$subject2 = "Sikeres jelentkezés a járási prózamondó versenyre";

$message1 .= "<p><strong>Versenyző neve:</strong> " . $vez_nev_tan . " " . $ker_nev_tan . "</p>";
$message1 .= "<p><strong>Az irodalmi mű címe:</strong> " . $mese_cime . "</p>";
$message1 .= "<p><strong>Iskola:</strong> " . $iskola_neve . "</p>";
$message1 .= "<p><strong>Korcsoport:</strong> " . $korcsoport . "</p>";
$message1 .= "<p><strong>Felkészítő pedagógus:</strong> " . $vez_nev_ped . " " . $ker_nev_ped . "</p>";
$message1 .= "<p><strong>Kapcsolattartó:</strong> " . $vez_nev_kapcs . " " . $ker_nev_kapcs . "</p>";
$message1 .= "<p><strong>Kapcsolattartó e-mail címe:</strong> " . $email . "</p>";



$message2 .= "<html><body>";
$message2 .= "<h4>Kedves " . $vez_nev_kapcs . " " . $ker_nev_kapcs . "!</h4>";
$message2 .= "<p>A Szegedi Petőfi Sándor Általános Iskola Szép beszéd” járási prózamondó versenyére megérkezett jelentkezése, a következő adatokkal:<p>";
$message2 .= '<table>&nbsp;</table>';
$message2 .= '<table rules="all" style="border-color: #666;" cellpadding="20">';
// $message2 .= "<tr style='background: #eee;'><td><strong>Érdeklődő:</strong></td><td>" . $_POST['name'] . "</td></tr>";
$message2 .= "<tr><td><strong>Versenyző neve:</strong></td><td>" . $vez_nev_tan . " " . $ker_nev_tan . "</td></tr>";
$message2 .= "<tr><td><strong>Az irodalmi mű címe:</strong></td><td>" . $mese_cime . "</td></tr>";
$message2 .= "<tr><td><strong>Iskola:</strong></td><td>" . $iskola_neve . "</td></tr>";
$message2 .= "<tr><td><strong>Korcsoport:</strong></td><td>" . $korcsoport . "</td></tr>";
$message2 .= "<tr><td><strong>Felkészítő pedagógus:</strong></td><td>" . $vez_nev_ped . " " . $ker_nev_ped . "</td></tr>";
$message2 .= "<tr><td><strong>Kapcsolattartó:</strong></td><td>" . $vez_nev_kapcs . " " . $ker_nev_kapcs . " " . $email . "</td></tr>";
$message2 .= "</table>";
$message2 .= "<p><p>";
$message2 .= "<p>Köszönjük regisztrációját!<br>Szeretettel várjuk Önöket a versenyen!<p>";
$message2 .= "<p><em>Iskola vezetőség</em><p>";
$message2 .= "</body></html>";

$organizerMailOk = registration_send_mail($to, $subject, $message1, $from);
$confirmationMailOk = registration_send_mail($from, $subject2, $message2);
$mailWarning = !$organizerMailOk || !$confirmationMailOk;

// címlista készítése


//visszaírányít egy oldalra, fontos, hogy ezután a sor után ne írj semmit
header("Location: /versenyek/hetedhet_orszagon_tul_sikeres_regisztracio" . (getenv("REGISTRATION_DEV") === "1" ? "?teszt=1" : ($mailWarning ? "?email=failed" : "")), true, 303);
exit;

/* ?>
<meta http-equiv="refresh" content="0; url=<?echo $thankyou;?>"">
<?php */