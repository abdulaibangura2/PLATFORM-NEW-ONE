from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

    @field_validator('*')
    @classmethod
    def valid_text(cls, value):
        if isinstance(value, str) and '\x00' in value:
            raise ValueError('Invalid text')
        return value


class ApplicationInput(Input):
    business_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(pattern=r'^\+?232[\s-]?\d{8}$')
    address: str = Field(default='', max_length=500)
    description: str = Field(default='', max_length=2000)


class ReviewInput(Input):
    decision: Literal['approved', 'rejected']
    reason: str = Field(default='', max_length=1000)

    @field_validator('reason')
    @classmethod
    def no_control_characters(cls, value):
        if '\x00' in value:
            raise ValueError('Invalid reason')
        return value


class ProfileInput(Input):
    name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=32, pattern=r'^$|^\+?232[\s-]?\d{8}$')


class LoginInput(Input):
    # Passwords must not be stripped, normalized, or logged.
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=False)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=256)
    role: Literal['customer', 'seller'] = 'customer'


class RegistrationInput(LoginInput):
    name: str = Field(min_length=2, max_length=160)
    businessName: str = Field(default='', max_length=160)
    phone: str = Field(default='', max_length=32)


class PasswordSetupInput(Input):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=False)
    password: str = Field(min_length=15, max_length=256)


class VerifyInput(Input):
    challengeId: str = Field(pattern=r'^[a-f0-9]{64}$')
    otp: str = Field(pattern=r'^\d{6}$')


class ResendInput(Input):
    challengeId: str = Field(pattern=r'^[a-f0-9]{64}$')


class OtpRequestInput(Input):
    email: str = Field(min_length=3, max_length=320)
    role: Literal['customer', 'seller'] = 'customer'
