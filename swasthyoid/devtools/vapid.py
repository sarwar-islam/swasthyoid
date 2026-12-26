"""`python -m swasthyoid.devtools.vapid`: a new key pair for reminders on the phone (core/push.py). Put the private one in the server's
environment as VAPID_PRIVATE_KEY and nowhere else; the server works out the public one itself. A new key means every device has to
be turned on again."""
import base64

from cryptography.hazmat.primitives.asymmetric import ec


def new_key():
    return base64.urlsafe_b64encode(ec.generate_private_key(ec.SECP256R1()).private_numbers().private_value.to_bytes(32, "big")).rstrip(b"=").decode()


if __name__ == "__main__":
    print(f"VAPID_PRIVATE_KEY={new_key()}")
